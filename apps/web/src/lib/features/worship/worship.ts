type HomeSession = { homeBranchCode: string | null };
type BranchStorage = Pick<Storage, 'getItem' | 'setItem'>;

const branchKey = 'grii.branch';

export function chosenBranch(storage: BranchStorage = localStorage) {
	return storage.getItem(branchKey);
}

export function chooseBranch(code: string, storage: BranchStorage = localStorage) {
	storage.setItem(branchKey, code);
}

export function homeBranchCode(session: HomeSession | null) {
	return session?.homeBranchCode ?? null;
}

export function currentBranchCode(session: HomeSession | null, storage?: BranchStorage) {
	return session ? homeBranchCode(session) : chosenBranch(storage);
}

const churchScreens = ['/', '/worship', '/events'] as const;

/** Where a guest goes after choosing a church: back to the screen that asked for it. */
export function churchReturn(next: string | null) {
	return churchScreens.find((path) => path === next) ?? '/';
}
