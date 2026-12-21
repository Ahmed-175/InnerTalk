export interface BranchLike {
  title?: string | null;
  messages?: { content?: string | null }[] | null;
}
export declare function branchDisplayTitle(branch: BranchLike, en?: boolean): string;
declare const branchTitle: { branchDisplayTitle: typeof branchDisplayTitle };
export default branchTitle;
