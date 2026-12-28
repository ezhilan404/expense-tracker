import * as Auth from 'expo-local-authentication';

/** False when the phone itself has no PIN, pattern or fingerprint. */
export const hasScreenLock = async () => (await Auth.getEnrolledLevelAsync()) !== Auth.SecurityLevel.NONE;

/** Asks for a fingerprint, with the phone's PIN or pattern as the other choice. */
export const confirmOwner = async (reason: string) => (await Auth.authenticateAsync({ promptMessage: reason })).success;
