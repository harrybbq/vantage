/**
 * The league table on the climb's Hub: position, face, name, the three
 * numbers on a desktop, the week and the rating. Prestige is the gold step
 * on each face (person/Face.jsx), so there is no column and no "P1".
 * The rows are the console's shape (console/hub/DivisionTable.jsx).
 *   rows [{ id, pos, name, avatarUrl, prestige, cats, weekly, ovr, isSelf }]
 */
import Face from '../person/Face';

const CATS = [['brain', 'Track'], ['fitness', 'Health'], ['social', 'Social']];
const num = v => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));

function Weekly({ v }) {
  const n = Number(v);
  if (v == null || !Number.isFinite(n) || n === 0) return <span className="cx-muted" aria-label="no change this week">–</span>;
  return <span className={n > 0 ? 'cx-dt-up' : 'cx-dt-down'} aria-label={`${n > 0 ? 'up' : 'down'} ${Math.abs(n)} this week`}>{n > 0 ? '▲' : '▼'}{Math.abs(n)}</span>;
}

export default function DivisionTable({ rows = [], showCats = false, limit = 0, note = null, onRow, label = 'League table' }) {
  let shown = rows;
  if (limit > 0 && rows.length > limit) {
    shown = rows.slice(0, limit);
    const me = rows.find(r => r.isSelf);
    if (me && !shown.includes(me)) shown = [...rows.slice(0, limit - 1), me];
  }
  return (
    <div className="cx-dt-wrap">
      <table className={`cx-dt${showCats ? ' has-cats' : ''}`} aria-label={label}>
        <thead>
          <tr>
            <th scope="col" className="cx-dt-pos"><span className="cx-sr">Position</span></th>
            <th scope="col" className="cx-dt-l">Player</th>
            {showCats && CATS.map(([k, name]) => <th key={k} scope="col">{name}</th>)}
            <th scope="col" title="This week">Week</th>
            <th scope="col">Rating</th>
          </tr>
        </thead>
        <tbody>
          {shown.map(r => (
            <tr key={r.id ?? r.pos} className={`is-link${r.isSelf ? ' is-me' : ''}`} onClick={() => onRow?.(r)}>
              <td className="cx-dt-pos cx-num">{r.pos}</td>
              <td className="cx-dt-name">
                <button type="button" className="cx-dt-who" onClick={e => { e.stopPropagation(); onRow?.(r); }}>
                  <Face name={r.name} url={r.avatarUrl} size={30} prestige={r.prestige} />
                  <span className="cx-dt-nm">{r.name}</span>
                </button>
              </td>
              {showCats && CATS.map(([k]) => <td key={k} className="cx-dt-att cx-num">{num(r.cats && r.cats[k]) ?? '–'}</td>)}
              <td className="cx-dt-wk cx-num"><Weekly v={r.weekly} /></td>
              <td className="cx-dt-ovr cx-num">{num(r.ovr) ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {note && <div className="cx-dt-foot"><span className="cx-dt-note">{note}</span></div>}
    </div>
  );
}
