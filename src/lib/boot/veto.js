/**
 * "Not this time" for classic's boot sequence.
 *
 * A fresh sign-in on a phone plays the sign-in moment (the logo building
 * itself). Classic's boot would then play straight after it, on the same
 * arrival: two animations where one was asked for. So whoever starts the
 * moment says so here, before the app mounts, and the boot's own
 * decision (hooks/useBootSequence → lib/boot/run `decide`) treats it as
 * it treats reduced motion: no boot, and recorded as spent so a reload a
 * moment later does not get a second opinion.
 *
 * Module scope on purpose: it lives exactly as long as the loaded page.
 */
let skip = false;
export const skipBootThisOpen = () => { skip = true; };
export const bootVetoed = () => skip;
/** Tests only. */
export const _resetBootVeto = () => { skip = false; };
