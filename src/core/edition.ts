/**
 * Which edition of bsb-mesh a build is. There are two, made from the same source:
 *
 * - the browser extension (`wxt build`);
 * - one script for a script manager such as Tampermonkey, Violentmonkey or, in Safari, Userscripts
 *   (`npm run build:userscript`, see `src/userscript/`).
 *
 * The script finds, shows and skips segments as the extension does and has the same settings page.
 * Left out is what takes an identity: marking, submitting, voting, a name. An identity is a key, and
 * a script manager keeps what a script stores in a place of the manager's own, which other scripts
 * may reach (in Userscripts for Safari they can).
 */
declare const __BSB_EDITION__: string | undefined;

/** This build is the script, not the extension. */
export const IS_USERSCRIPT: boolean =
  typeof __BSB_EDITION__ === 'string' && __BSB_EDITION__ === 'userscript';

/** Marking, submitting and voting are part of this build. */
export const CAN_CONTRIBUTE: boolean = !IS_USERSCRIPT;
