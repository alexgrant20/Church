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
