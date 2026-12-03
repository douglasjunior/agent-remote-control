const SETUP = /(not found in PATH|ENOENT|not installed|command not found)/i;
const LOGIN = /\b(log ?in|logged out|sign ?in|auth\w*|unauthori[sz]ed|credentials?|401)\b/i;
const QUOTA = /\b(quota|rate[ -]?limit\w*|usage limit|limit reached|too many requests|out of credits|429)\b/i;

/**
 * Why an agent stopped, read from its error: a CLI that cannot start, or one that names a lost login or an exhausted
 * plan in its own words, matched by the words the CLIs share. A usage limit wins over a login, since its messages
 * often mention the account.
 */
export function classifyAgentFailure(errorMessage: string): 'setup' | 'login' | 'quota' | 'failed' {
  if (SETUP.test(errorMessage)) {
    return 'setup';
  }
  if (QUOTA.test(errorMessage)) {
    return 'quota';
  }
  return LOGIN.test(errorMessage) ? 'login' : 'failed';
}
