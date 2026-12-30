/**
 * The climb's shell is the console's, untouched: same bars, same tabs, same
 * page-background sheet. What differs is drawn by shell.css. The one thing
 * a stylesheet cannot know is your prestige, so this hands it the gold step
 * for your own face (person/step.js) as custom properties on a wrapper that
 * has no box of its own.
 */
import ConsoleShell from '../../console/shell/ConsoleShell';
import { stepOn, faceMask, prestigeOf } from '../person/step';
import { stepFinish } from '../person/finish';
import { stepVars } from '../person/Face';

const FACE = 32;   // the size ConsoleShell draws your face at, in both bars

export default function ClimbShell(props) {
  const p = prestigeOf(props.S?.prestige), { s, out } = stepOn(FACE);
  const style = p ? { ...stepVars(s, p), '--me': `"${p}"`, '--me-mask': faceMask(FACE, p, false), '--out': `${out}px` } : undefined;
  return <div className={['cx-climb-shell', p ? 'has-step' : '', stepFinish(p)].filter(Boolean).join(' ')} style={style}><ConsoleShell {...props} /></div>;
}
