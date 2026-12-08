import { afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import {
  ensureBrowserStorageShims,
  localStore,
  resetBrowserStorageShims,
} from './helpers/browserShims';

ensureBrowserStorageShims();

import {
  commitInitialEncryptionSetup,
  DEFAULT_PUBLIC_SETTINGS,
  loadAllAppData,
  loadPublicSettings,
  putInStore,
} from '../src/db/indexedDb';
import {
  checkWebAuthnCapabilities,
  clearActiveEncryptionKey,
  clearPendingWebAuthnChallenge,
  clearPinLockoutState,
  consumeWebAuthnChallenge,
  derEcdsaToP1363,
  hasActiveEncryptionKey,
  initializeEncryptionWithSecret,
  issueWebAuthnChallenge,
  parseWebAuthnMetadata,
  registerWebAuthnUnlock,
  unlockEncryptionWithSecret,
  unlockEncryptionWithWebAuthn,
  WebAuthnUnlockError,
} from '../src/utils/security';
import type { Tenant } from '../src/types/ledger';

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function derEncodeInt(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.length - 1 && raw[start] === 0x00) {
    start++;
  }
  const trimmed = raw.subarray(start);
  const needsZeroPad = (trimmed[0] & 0x80) !== 0;
  const out = new Uint8Array(2 + trimmed.length + (needsZeroPad ? 1 : 0));
  out[0] = 0x02;
  out[1] = trimmed.length + (needsZeroPad ? 1 : 0);
  if (needsZeroPad) {
    out[2] = 0x00;
    out.set(trimmed, 3);
  } else {
    out.set(trimmed, 2);
  }
  return out;
}

function p1363ToDerEcdsa(sig: Uint8Array): Uint8Array {
  const r = derEncodeInt(sig.subarray(0, 32));
  const s = derEncodeInt(sig.subarray(32, 64));
  const out = new Uint8Array(2 + r.length + s.length);
  out[0] = 0x30;
  out[1] = r.length + s.length;
  out.set(r, 2);
  out.set(s, 2 + r.length);
  return out;
}

async function buildAuthData(
  rpId: string,
  flags: number,
  signCount: number
): Promise<Uint8Array> {
  const rpIdHash = new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rpId))
  );
  const out = new Uint8Array(37);
  out.set(rpIdHash, 0);
  out[32] = flags;
  new DataView(out.buffer).setUint32(33, signCount, false);
  return out;
}

interface MockAuthenticatorState {
  origin: string;
  hostname: string;
  secureContext: boolean;
  platformAvailable: boolean;
  prfSupported: boolean;
  prfEvalOnCreate: boolean;
  keyPair: CryptoKeyPair;
  spkiBytes: Uint8Array;
  credId: Uint8Array;
  prfSecret: Uint8Array;
  signCount: number;
  lastCreateOptions?: PublicKeyCredentialCreationOptions;
  lastGetOptions?: PublicKeyCredentialRequestOptions;
  overrideGetCredential?: (
    opts: PublicKeyCredentialRequestOptions
  ) => Promise<Credential | null>;
}

async function createMockAuthenticator(): Promise<MockAuthenticatorState> {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const spkiBytes = new Uint8Array(
    await crypto.subtle.exportKey('spki', keyPair.publicKey)
  );
  return {
    origin: 'https://ssajarif.github.io',
    hostname: 'ssajarif.github.io',
    secureContext: true,
    platformAvailable: true,
    prfSupported: true,
    prfEvalOnCreate: false,
    keyPair,
    spkiBytes,
    credId: crypto.getRandomValues(new Uint8Array(32)),
    prfSecret: crypto.getRandomValues(new Uint8Array(32)),
    signCount: 0,
  };
}

function installWebAuthnShims(state: MockAuthenticatorState) {
  Object.defineProperty(globalThis, 'isSecureContext', {
    configurable: true,
    get: () => state.secureContext,
  });
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: {
      origin: state.origin,
      hostname: state.hostname,
    },
  });
  Object.defineProperty(globalThis, 'PublicKeyCredential', {
    configurable: true,
    value: class MockPublicKeyCredential {
      static async isUserVerifyingPlatformAuthenticatorAvailable() {
        return state.platformAvailable;
      }
    },
  });

  const makeClientData = (
    type: 'webauthn.create' | 'webauthn.get',
    challenge: BufferSource,
    origin = state.origin,
    crossOrigin = false
  ) => {
    const challengeBytes =
      challenge instanceof ArrayBuffer
        ? new Uint8Array(challenge)
        : new Uint8Array(
            challenge.buffer,
            challenge.byteOffset,
            challenge.byteLength
          );
    return toArrayBuffer(
      new TextEncoder().encode(
        JSON.stringify({
          type,
          challenge: toBase64Url(challengeBytes),
          origin,
          crossOrigin,
        })
      )
    );
  };

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      credentials: {
        create: async (opts?: CredentialCreationOptions) => {
          const pk = opts?.publicKey;
          if (!pk) throw new Error('Missing publicKey');
          state.lastCreateOptions = pk;
          const clientDataJSON = makeClientData('webauthn.create', pk.challenge);
          const regAuthData = await buildAuthData(state.hostname, 0x45, 0);
          const prfFirst =
            state.prfSupported && state.prfEvalOnCreate
              ? toArrayBuffer(state.prfSecret)
              : undefined;

          return {
            id: toBase64Url(state.credId),
            rawId: toArrayBuffer(state.credId),
            type: 'public-key',
            response: {
              clientDataJSON,
              attestationObject: new ArrayBuffer(0),
              getAuthenticatorData: () => toArrayBuffer(regAuthData),
              getPublicKey: () => toArrayBuffer(state.spkiBytes),
              getPublicKeyAlgorithm: () => -7,
              getTransports: () => ['internal'],
            },
            getClientExtensionResults: () =>
              state.prfSupported
                ? {
                    prf: {
                      enabled: true,
                      ...(prfFirst ? { results: { first: prfFirst } } : {}),
                    },
                  }
                : { prf: { enabled: false } },
          } as unknown as PublicKeyCredential;
        },
        get: async (opts?: CredentialRequestOptions) => {
          const pk = opts?.publicKey;
          if (!pk) throw new Error('Missing publicKey');
          state.lastGetOptions = pk;
          if (state.overrideGetCredential) {
            return state.overrideGetCredential(pk);
          }
          state.signCount += 1;
          const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
          const authData = await buildAuthData(
            pk.rpId || state.hostname,
            0x05, // UP (0x01) + UV (0x04)
            state.signCount
          );
          const clientDataHash = new Uint8Array(
            await crypto.subtle.digest('SHA-256', clientDataJSON)
          );
          const signedPayload = new Uint8Array(
            authData.byteLength + clientDataHash.byteLength
          );
          signedPayload.set(authData, 0);
          signedPayload.set(clientDataHash, authData.byteLength);

          const p1363Sig = new Uint8Array(
            await crypto.subtle.sign(
              { name: 'ECDSA', hash: 'SHA-256' },
              state.keyPair.privateKey,
              signedPayload
            )
          );
          const derSig = p1363ToDerEcdsa(p1363Sig);

          return {
            id: toBase64Url(state.credId),
            rawId: toArrayBuffer(state.credId),
            type: 'public-key',
            response: {
              clientDataJSON,
              authenticatorData: toArrayBuffer(authData),
              signature: toArrayBuffer(derSig),
              userHandle: null,
            },
            getClientExtensionResults: () =>
              state.prfSupported
                ? { prf: { results: { first: toArrayBuffer(state.prfSecret) } } }
                : {},
          } as unknown as PublicKeyCredential;
        },
      },
    },
  });

  return { makeClientData };
}

beforeAll(async () => {
  await loadPublicSettings();
});

beforeEach(async () => {
  resetBrowserStorageShims();
  clearActiveEncryptionKey();
  clearPendingWebAuthnChallenge();
  clearPinLockoutState();
  await loadPublicSettings();
});

afterEach(() => {
  clearPendingWebAuthnChallenge();
});

describe('Amar Bari WebAuthn PRF & Assertion Verification', () => {
  test('1. Registration requires valid PIN/passphrase, enforces userVerification=required + PRF, and stores zero plaintext DEK', async () => {
    const auth = await createMockAuthenticator();
    installWebAuthnShims(auth);

    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      '4829',
      'pin4'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });

    // Wrong current PIN is rejected before WebAuthn registration succeeds
    await expect(
      registerWebAuthnUnlock({
        currentSecret: '0000',
        storedPinHash: pinHash,
        currentMeta: encryptionMeta,
      })
    ).rejects.toThrow(/incorrect/i);

    // Unsupported PRF fails cleanly with prf_unavailable
    auth.prfSupported = false;
    try {
      await registerWebAuthnUnlock({
        currentSecret: '4829',
        storedPinHash: pinHash,
        currentMeta: encryptionMeta,
      });
      expect.unreachable('Expected prf_unavailable error');
    } catch (err) {
      expect(err).toBeInstanceOf(WebAuthnUnlockError);
      expect((err as WebAuthnUnlockError).reason).toBe('prf_unavailable');
    }

    // Valid registration where create() returns prf.enabled=true and triggers confirmation get()
    auth.prfSupported = true;
    auth.prfEvalOnCreate = false;
    const meta = await registerWebAuthnUnlock({
      currentSecret: '4829',
      storedPinHash: pinHash,
      currentMeta: encryptionMeta,
    });

    expect(auth.lastCreateOptions?.authenticatorSelection?.userVerification).toBe(
      'required'
    );
    expect(auth.lastCreateOptions?.rp.id).toBe('ssajarif.github.io');
    expect(auth.lastCreateOptions?.challenge.byteLength).toBe(32);
    expect(auth.lastGetOptions?.userVerification).toBe('required');
    expect(meta.version).toBe(1);
    expect(meta.rpId).toBe('ssajarif.github.io');
    expect(meta.publicKeyAlg).toBe(-7);
    expect(meta.publicKeySpki).toBeString();
    expect(meta.wrappedDek).toBeString();
    expect(meta.signCount).toBe(1);

    // Ensure no plaintext DEK or PRF secret appears in persisted metadata
    const serialized = JSON.stringify(meta);
    expect(serialized).not.toContain(toBase64Url(auth.prfSecret));
    expect(localStore.size).toBe(0);
  });

  test('2. Valid WebAuthn assertion unwraps non-extractable DEK and unlocks encrypted database records', async () => {
    const auth = await createMockAuthenticator();
    auth.prfEvalOnCreate = true;
    installWebAuthnShims(auth);

    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      '7391',
      'pin4'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });

    const sampleTenant: Tenant = {
      id: 'tenant_webauthn',
      name: 'Abdul Karim',
      phone: '01711223344',
      nidNumber: '1990123456789',
      permanentAddress: 'Dhanmondi, Dhaka',
    };
    await putInStore('tenants', sampleTenant);

    const webauthnMeta = await registerWebAuthnUnlock({
      currentSecret: '7391',
      storedPinHash: pinHash,
      currentMeta: encryptionMeta,
    });

    // Lock the app and verify key is cleared
    clearActiveEncryptionKey();
    expect(hasActiveEncryptionKey()).toBe(false);

    // Unlock via WebAuthn + PRF
    const res = await unlockEncryptionWithWebAuthn(webauthnMeta);
    expect(res.valid).toBe(true);
    expect(res.signatureVerifiedLocally).toBe(true);
    expect(res.nextSignCount).toBe(1);
    expect(hasActiveEncryptionKey()).toBe(true);

    // Verify encrypted record is now readable
    const loaded = await loadAllAppData();
    expect(loaded.tenants[0]?.nidNumber).toBe('1990123456789');
  });

  test('3. Rejects missing UV/UP flags, rpIdHash mismatch, credentialId mismatch, tampered signature, challenge mismatch/replay, and signCount rollback while keeping PIN fallback', async () => {
    const auth = await createMockAuthenticator();
    auth.prfEvalOnCreate = true;
    const { makeClientData } = installWebAuthnShims(auth);

    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      '9513',
      'pin4'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });
    const webauthnMeta = await registerWebAuthnUnlock({
      currentSecret: '9513',
      storedPinHash: pinHash,
      currentMeta: encryptionMeta,
    });

    // Advance stored signCount to 5 to verify rollback protection
    const activeMeta = { ...webauthnMeta, signCount: 5 };
    auth.signCount = 5;

    clearActiveEncryptionKey();

    // Helper to build custom assertion responses
    const signCustom = async (
      authData: Uint8Array,
      clientDataJSON: ArrayBuffer
    ): Promise<Uint8Array> => {
      const clientDataHash = new Uint8Array(
        await crypto.subtle.digest('SHA-256', clientDataJSON)
      );
      const signed = new Uint8Array(authData.length + clientDataHash.length);
      signed.set(authData, 0);
      signed.set(clientDataHash, authData.length);
      const p1363 = new Uint8Array(
        await crypto.subtle.sign(
          { name: 'ECDSA', hash: 'SHA-256' },
          auth.keyPair.privateKey,
          signed
        )
      );
      return p1363ToDerEcdsa(p1363);
    };

    // Case A: Missing UV flag (flags = 0x01 only UP, no UV)
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData(auth.hostname, 0x01, 6);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const noUv = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(noUv.valid).toBe(false);
    expect(noUv.reason).toBe('verification_failed');
    expect(hasActiveEncryptionKey()).toBe(false);

    // Case B: rpIdHash mismatch (evil.example)
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData('evil.example', 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const badRp = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(badRp.valid).toBe(false);
    expect(badRp.reason).toBe('verification_failed');

    // Case C: Returned credential ID mismatch
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData(auth.hostname, 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      const wrongCredId = new Uint8Array(auth.credId);
      wrongCredId[0] ^= 0xff;
      return {
        id: toBase64Url(wrongCredId),
        rawId: toArrayBuffer(wrongCredId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const badCred = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(badCred.valid).toBe(false);
    expect(badCred.reason).toBe('verification_failed');

    // Case D: Challenge mismatch & crossOrigin=true
    auth.overrideGetCredential = async () => {
      const staleChallenge = crypto.getRandomValues(new Uint8Array(32));
      const clientDataJSON = makeClientData(
        'webauthn.get',
        staleChallenge,
        auth.origin,
        false
      );
      const authData = await buildAuthData(auth.hostname, 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const badChallenge = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(badChallenge.valid).toBe(false);
    expect(badChallenge.reason).toBe('verification_failed');

    // Verify single-use challenge cannot be consumed twice
    const issued = issueWebAuthnChallenge('get');
    expect(consumeWebAuthnChallenge('get')).toEqual(issued);
    expect(consumeWebAuthnChallenge('get')).toBeNull();

    // Case E: Tampered ECDSA signature
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData(auth.hostname, 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      sig[sig.length - 1] ^= 0xff;
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const badSig = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(badSig.valid).toBe(false);
    expect(badSig.reason).toBe('verification_failed');
    expect(hasActiveEncryptionKey()).toBe(false);

    // Case F: Cloned / rolled-back signCount (returned 5 <= stored 5)
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData(auth.hostname, 0x05, 5);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const badCounter = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(badCounter.valid).toBe(false);
    expect(badCounter.reason).toBe('verification_failed');

    // Case G: User cancellation (NotAllowedError) & missing PRF output
    auth.overrideGetCredential = async () => {
      throw new DOMException('User cancelled', 'NotAllowedError');
    };
    const cancelled = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(cancelled.valid).toBe(false);
    expect(cancelled.reason).toBe('cancelled');

    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData('webauthn.get', pk.challenge);
      const authData = await buildAuthData(auth.hostname, 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({}),
      } as unknown as PublicKeyCredential;
    };
    const noPrf = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(noPrf.valid).toBe(false);
    expect(noPrf.reason).toBe('prf_unavailable');
    expect(hasActiveEncryptionKey()).toBe(false);

    // Case H: ConstraintError & Insecure context rejected cleanly
    auth.overrideGetCredential = async () => {
      throw new DOMException('UV constraint unsatisfied', 'ConstraintError');
    };
    const uvUnsupported = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(uvUnsupported.valid).toBe(false);
    expect(uvUnsupported.reason).toBe('unsupported');

    // Case I: crossOrigin=true rejected cleanly even with valid challenge
    auth.overrideGetCredential = async (pk) => {
      const clientDataJSON = makeClientData(
        'webauthn.get',
        pk.challenge,
        auth.origin,
        true
      );
      const authData = await buildAuthData(auth.hostname, 0x05, 6);
      const sig = await signCustom(authData, clientDataJSON);
      return {
        id: toBase64Url(auth.credId),
        rawId: toArrayBuffer(auth.credId),
        type: 'public-key',
        response: {
          clientDataJSON,
          authenticatorData: toArrayBuffer(authData),
          signature: toArrayBuffer(sig),
        },
        getClientExtensionResults: () => ({
          prf: { results: { first: toArrayBuffer(auth.prfSecret) } },
        }),
      } as unknown as PublicKeyCredential;
    };
    const crossOriginAttempt = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(crossOriginAttempt.valid).toBe(false);
    expect(crossOriginAttempt.reason).toBe('verification_failed');

    // Insecure context rejected cleanly
    auth.secureContext = false;
    expect((await checkWebAuthnCapabilities()).supported).toBe(false);
    const insecure = await unlockEncryptionWithWebAuthn(activeMeta);
    expect(insecure.valid).toBe(false);
    expect(insecure.reason).toBe('unsupported');
    auth.secureContext = true;

    // PIN fallback still works immediately after WebAuthn errors/cancellations
    const pinFallback = await unlockEncryptionWithSecret(
      '9513',
      pinHash,
      encryptionMeta
    );
    expect(pinFallback.valid).toBe(true);
    expect(hasActiveEncryptionKey()).toBe(true);
  });

  test('4. Rejects malformed ASN.1 DER signatures, malformed metadata, and tampered wrappedDek', async () => {
    const auth = await createMockAuthenticator();
    auth.prfEvalOnCreate = true;
    installWebAuthnShims(auth);

    expect(derEcdsaToP1363(new Uint8Array([0x00, 0x01]))).toBeNull();
    expect(parseWebAuthnMetadata({ version: 1, rpId: 'ssajarif.github.io' })).toBeNull();

    const { pinHash, encryptionMeta } = await initializeEncryptionWithSecret(
      'AmarBari#Safe99',
      'passphrase'
    );
    await commitInitialEncryptionSetup({
      ...DEFAULT_PUBLIC_SETTINGS,
      pinHash,
      encryptionMeta,
    });
    const meta = await registerWebAuthnUnlock({
      currentSecret: 'AmarBari#Safe99',
      storedPinHash: pinHash,
      currentMeta: encryptionMeta,
    });

    clearActiveEncryptionKey();

    // Tamper wrappedDek so AES-GCM authentication fails even on valid assertion
    const tamperedWrapped =
      meta.wrappedDek.slice(0, -2) + (meta.wrappedDek.endsWith('A') ? 'B' : 'A');
    const res = await unlockEncryptionWithWebAuthn({
      ...meta,
      wrappedDek: tamperedWrapped,
    });
    expect(res.valid).toBe(false);
    expect(hasActiveEncryptionKey()).toBe(false);
  });
});
