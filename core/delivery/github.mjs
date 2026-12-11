/** Optional GitHub API surface — disabled by default; no credentials stored. */
export class GitHubDelivery {
  constructor(config = {}) {
    this.enabled = config.githubShipping === true;
  }

  createPullRequest() {
    throw Error('PR workflow disabled by main-only policy');
  }

  mergePullRequest() {
    throw Error('Merge/cleanup disabled by main-only policy');
  }

  deleteBranch() {
    throw Error('Branch deletion disabled by policy');
  }
}
