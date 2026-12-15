/** What the guest library on this device holds. The trash counts, because it is copied too. */
export type GuestLibrarySummary = {
  sourceCount: number;
  collectionCount: number;
};

export type GuestLibraryMoveResult = {
  sourceCount: number;
  collectionCount: number;
  /** Sources the account already had, so they were left alone. */
  existingCount: number;
  /** Sources that were not saved. Running the move again tries them again. */
  failedCount: number;
  /** Files the guest library itself had lost. Their sources are copied without them. */
  missingFileCount: number;
};
