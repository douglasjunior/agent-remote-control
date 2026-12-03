const LOGIN = /\b(log ?in|logged out|sign ?in|auth\w*|unauthori[sz]ed|credentials?|401)\b/i;
const QUOTA = /\b(quota|rate[ -]?limit\w*|usage limit|limit reached|too many requests|out of credits|429)\b/i;

/**
 * Why an agent stopped, read from its error: the CLIs name a lost login or an exhausted plan in their own words, so
 * this matches the words they share. A usage limit wins over a login, since its messages often mention the account.
 */
export function classifyAgentFailure(errorMessage: string): 'login' | 'quota' | 'failed' {
  if (QUOTA.test(errorMessage)) {
    return 'quota';
  }
  return LOGIN.test(errorMessage) ? 'login' : 'failed';
}
