import * as repo from './repository';

// Counted before the password is checked, in one atomic statement: parallel requests cannot all
// pass a separate "is it locked?" read and buy one password guess each.
export const reserveAttempt = (identifierHash: string) => repo.reserveAttempt(identifierHash);

export const clearFailures = (identifierHash: string) => repo.deleteThrottle(identifierHash);
