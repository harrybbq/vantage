/**
 * RatingsPanel — F5 Sprint 3 surface (Ledger design, 2026-05-12),
 * extended in Sprint 5 with self-checks for all four categories.
 *
 * Terminal-flavoured monospace card. Dense, narrow-sidebar friendly,
 * the most data-dense of the candidate designs. Renders:
 *
 *   [ OVR ] huge serif italic number /99       → TIER (coloured)
 *   01 ◉ TRACK    ··········■■■■···········  64
 *   02 ▲ HEALTH   ··········■■■■■■■■■········  72
 *   03 ◌ SOCIAL   ··········■····················  46
 *
 * Reads S.ratings (local cache, refreshed by useRatings on 1.5s
 * debounce). Friend-visible canonical truth lives on profiles.ratings
 * server-side — tampering with S.ratings only affects your own view.
 *
 * Tap any row → breakdown modal: where that number's points came from,
 * by the rules in force (lib/ratings/rules.js). The self-checks counted
 * under the rules before 2026-12-30 and not since, so the "Take the
 * check" CTA is only there while those still answer (S.ratingClimb is
 * null). Results already taken stay in S.
 */
import { useState, useRef, useEffect, lazy, Suspense } from 'react';
import Icon from './Icon';
import { categoryBreakdown, ratingCtx } from '../lib/ratings/derive';
import { climbBreakdown, climbOf } from '../lib/ratings/rules';
import { adoptRating } from '../lib/ratings/adopt';
import { ratingName } from '../lib/ratings/names';
import { categoryProfile, nextStep } from '../lib/ratings/profile';
import { getTodayStr } from '../utils/helpers';
import { ovrTier } from '../lib/ratings/tiers';
import { PRESTIGE_MAX } from '../lib/ratings/prestige';
import RatingsDonut from './ratings/RatingsDonut';
import { RATING_COLOURS, ratingShares } from '../lib/ratings/palette';
import { useDarkSurface } from '../hooks/useDarkSurface';
import { useDesign } from '../hooks/useDesign';
import PrestigeRewardsButton from './PrestigeRewardsButton';
import { supabase } from '../lib/supabase';
import { apiFetch } from '../lib/authFetch';
import { isCooldownActive, daysUntilRetake } from './SelfCheck';
import BrainCheck   from './BrainCheck';
import FinanceCheck from './FinanceCheck';
import FitnessCheck from './FitnessCheck';
import SocialCheck  from './SocialCheck';
import { backdropClose } from '../utils/backdropClose';
import Overlay from './ui/Overlay';
import { useOverallWord } from '../hooks/useOverallWord';
import { ask } from '../lib/ask';

// The sheet that says a prestige was taken: the console's and the climb's.
const PrestigeMoment = lazy(() => import('../design/PrestigeMoment'));

// Finance left the rating on 2026-12-14 (lib/ratings/derive.js CATEGORIES).
const CATEGORIES = [
  { id: 'brain',   label: ratingName('brain'),   icon: '◉' },
  { id: 'fitness', label: ratingName('fitness'), icon: '▲' },
  { id: 'social',  label: ratingName('social'),  icon: '◌' },
];

// Per-category self-check metadata. `stateKey` is where the score
// object lives on the user's state; `Component` is the wrapper that
// supplies its question bank to the generic SelfCheck engine.
const SELF_CHECKS = {
  brain: {
    stateKey: 'brainScore',
    Component: BrainCheck,
    ctaTitle: 'Reasoning self-check',
    blurb: '16 short reasoning questions · 12-min cap · contributes ~2–6 points.',
  },
  finance: {
    stateKey: 'financeScore',
    Component: FinanceCheck,
    ctaTitle: 'Finance literacy self-check',
    blurb: '16 short money-literacy questions · 12-min cap · contributes ~2–6 points.',
  },
  fitness: {
    stateKey: 'fitnessScore',
    Component: FitnessCheck,
    ctaTitle: 'Exercise knowledge self-check',
    blurb: '16 short exercise-science questions · 12-min cap · contributes ~2–6 points.',
  },
  social: {
    stateKey: 'socialScore',
    Component: SocialCheck,
    ctaTitle: 'Social skills self-check',
    blurb: '16 short interpersonal-skills questions · 12-min cap · contributes ~2–6 points.',
  },
};

/**
 * Three-tier scale to match the Ledger mockup's right-side label.
 * Boundaries: 1-39 Starting, 40-79 Mid, 80-99 Elite. Colours chosen
 * to read against both cream and dark backgrounds via CSS vars.
 */
function tier(score) {
  if (score >= 80) return { label: 'Elite',    color: 'var(--gold, #c8970a)',   key: 'elite' };
  if (score >= 40) return { label: 'Mid',      color: 'var(--em, #1a7a4a)',     key: 'mid' };
  return                  { label: 'Starting', color: 'var(--text-muted)',      key: 'starting' };
}

export default function RatingsPanel({ S, update, compact = false }) {
  /* `__slim` brands the copy painted from the local backup while the
     cloud round trip is still out. Its ratings are last session's, and
     printing one that corrects itself half a second later is how a
     working app comes to look like a broken one — the user has no way
     to tell which of the two numbers was the lie. So the ledger says
     nothing until it can say something true. */
  const settling = !!S?.__slim;
  const overall = useOverallWord();
  const { isConsole } = useDesign();
  const r = S?.ratings || {};
  const ovr = r.ovr || 1;
  // OVR glow band (Bronze…Ruby) — distinct from the prestige LEVEL
  // (S.prestige / profiles.prestige, the colour+numeral badge).
  const glow = ovrTier(ovr);
  const prestigeLevel = S?.prestige || 0;
  const [activeBreakdown, setActiveBreakdown] = useState(null);
  const [activeCheck, setActiveCheck] = useState(null);
  const [menu, setMenu] = useState(null); // long-press transparency menu { x, y }
  const [prestiging, setPrestiging] = useState(false);
  const [reached, setReached] = useState(null);   // the prestige just taken: its moment is on screen
  // Data-viz colour is chosen per surface rather than flipped, so the
  // donut has to know which set of steps it is drawing on.
  const dark = useDarkSurface();
  const donutColours = RATING_COLOURS[dark ? 'dark' : 'light'];
  const byId = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
  // One computation of the shares, used by the ring and the legend, so
  // the two can never disagree about a number.
  // Same source as the donut, including while settling — a ring drawn
  // from nothing beside a key full of last session's numbers would be
  // two different answers to one question.
  const shares = ratingShares(settling ? {} : r, CATEGORIES);
  const [prestigeError, setPrestigeError] = useState(null);
  const focus = categoryProfile(S, { today: getTodayStr() });
  // CTA shows on the local OVR hitting 99; the endpoint re-checks the
  // CANONICAL profiles.ratings_ovr, so a gamed local value gets a 400.
  const canPrestige = !settling && ovr >= 99 && prestigeLevel < PRESTIGE_MAX && !!update;

  async function handlePrestigeUp() {
    if (prestiging) return;
    const to = prestigeLevel + 1;
    if (!(await ask({
      title: `Take Prestige ${to}?`,
      body: `Your rating starts its climb again${climbOf(S) ? ' tomorrow' : ''}. Your goals, logs, coins and honours all stay. This can’t be undone.`,
      yes: `Take Prestige ${to}`,
      classic: `Prestige up? Your ${overall} resets to climb again from the floor${climbOf(S) ? ', starting tomorrow,' : ''} and you earn the P${to} badge. ` +
        'Goals, logs, coins and honours all stay. This is permanent.',
    }))) return;
    setPrestiging(true);
    setPrestigeError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      if (!token) throw new Error('Not signed in.');
      const res = await apiFetch('/.netlify/functions/prestige-up', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Prestige failed.');
      // Adopt the server's post-prestige numbers immediately.
      update(prev => adoptRating(prev, body));
      if (isConsole) setReached(typeof body.prestige === 'number' && body.prestige > 0 ? body.prestige : to);
    } catch (e) {
      setPrestigeError(e.message || 'Prestige failed.');
    } finally {
      setPrestiging(false);
    }
  }

  const ActiveCheckCmp = activeCheck ? SELF_CHECKS[activeCheck]?.Component : null;

  // Transparency — shares the same per-module flag the desktop right-click
  // menu uses (S.moduleTransparency.ratings), applied here via React so it
  // works on mobile too. Long-press opens a menu to toggle it.
  const transparent = !!(S?.moduleTransparency?.ratings);
  const lpTimer = useRef(0);
  const lpStart = useRef({ x: 0, y: 0 });
  const suppressClick = useRef(false);

  function setTransparent(val) {
    update && update(prev => ({
      ...prev,
      moduleTransparency: { ...(prev.moduleTransparency || {}), ratings: val },
    }));
  }
  function onTouchStart(e) {
    if (!update || e.touches.length !== 1) return;
    lpStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    clearTimeout(lpTimer.current);
    lpTimer.current = setTimeout(() => {
      suppressClick.current = true;
      setMenu({ x: lpStart.current.x, y: lpStart.current.y });
      if (navigator.vibrate) { try { navigator.vibrate(15); } catch { /* ignore */ } }
    }, 450);
  }
  function onTouchMove(e) {
    const t = e.touches[0];
    if (!t) return;
    if (Math.abs(t.clientX - lpStart.current.x) > 8 || Math.abs(t.clientY - lpStart.current.y) > 8) {
      clearTimeout(lpTimer.current);
    }
  }
  function onTouchEnd() { clearTimeout(lpTimer.current); }

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const id = setTimeout(() => {
      document.addEventListener('pointerdown', close);
      document.addEventListener('scroll', close, true);
    }, 0);
    return () => {
      clearTimeout(id);
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  return (
    <>
      {reached != null && <Suspense fallback={null}><PrestigeMoment to={reached} tomorrow={!!climbOf(S)} onClose={() => setReached(null)} /></Suspense>}
      <div
        className={`ratings-ledger${compact ? ' ratings-ledger-compact' : ''}`}
        data-transparent={transparent ? 'true' : undefined}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        // Swallow the row tap that would otherwise fire after a long-press.
        onClickCapture={e => { if (suppressClick.current) { suppressClick.current = false; e.preventDefault(); e.stopPropagation(); } }}
      >
        {/* Header bar — mono eyebrow + version label */}
        <div className="ratings-ledger-head">
          <span className="ratings-ledger-eyebrow">{isConsole ? 'Your three numbers' : 'RATINGS · LEDGER'}</span>
          {!isConsole && <span className="ratings-ledger-tag">F5 · S3</span>}
        </div>

        {/* The donut. Each arc is that number's share of the rating as it
            is counted (palette.js ratingShares), so the ring says where a rating comes FROM while
            the number in the hole says how high it is. Arcs are
            controls — tapping one opens the same breakdown the legend
            row does. */}
        <div className="ratings-ledger-body">
        <div className="ratings-ledger-donut-wrap" data-admin-target="rating">
          <RatingsDonut
            categories={CATEGORIES}
            ratings={settling ? {} : r}
            ovr={settling ? null : ovr}
            tier={glow}
            prestigeLabel={prestigeLevel > 0 ? `PRESTIGE ${prestigeLevel}` : ''}
            dark={dark}
            size={compact ? 132 : 156}
            onSelect={setActiveBreakdown}
          />
          {/* The tier in words, for anyone who cannot use the colour.
              Not drawn — the donut says it in the tint, and a visible
              repeat is what we just removed. */}
          <span className="sr-only">
            {settling ? 'Loading your overall rating' : <>
              Overall rating {ovr} of 99
              {prestigeLevel > 0 ? `, prestige ${prestigeLevel}` : ''}
            </>}
          </span>
        </div>


        {/* Prestige-up CTA — only at OVR 99 and below the prestige cap.
            The server re-validates against canonical profiles values. */}
        {canPrestige && (
          <button
            type="button"
            className="prestige-up-cta"
            onClick={handlePrestigeUp}
            disabled={prestiging}
          >
            {prestiging ? 'Prestiging…' : <span style={{display:'inline-flex',alignItems:'center',gap:6}}><Icon name="star" size={14} /> {isConsole ? `Take Prestige ${prestigeLevel + 1}` : `Prestige up — earn P${prestigeLevel + 1}`}</span>}
          </button>
        )}
        {prestigeError && (
          <div style={{ fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'rgb(220,60,60)' }}>
            {prestigeError}
          </div>
        )}
        <PrestigeRewardsButton S={S} />

        {/* Legend. Always present, and it is what stops identity ever
            resting on colour alone — every arc gets a word, its score
            and its share in writing. That is also the relief the
            palette owes for the two steps that sit under 3:1 against
            their surface. */}
        <ul className="ratings-ledger-legend">
          {shares.map((s, i) => {
            const c = byId[s.id];
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className="ratings-legend-row"
                  onClick={() => setActiveBreakdown(s.id)}
                  aria-label={settling
                    ? `${c.label} — loading`
                    : `${c.label} ${s.value} of 99, ${s.pct} percent of your rating — open breakdown`}
                >
                  {/* Same number as the arc wears. The palette is a ramp,
                      so neighbouring slices are meant to resemble each
                      other — this is what pairs a row to its arc without
                      relying on that resemblance. */}
                  <span className="ratings-legend-idx" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="ratings-legend-chip" aria-hidden="true"
                        style={{ background: donutColours[s.id] }} />
                  <span className="ratings-legend-label">{c.label}</span>
                  <span className="ratings-legend-share">{settling ? '' : `${s.pct}%`}</span>
                  <span className="ratings-legend-score">{settling ? '—' : s.value}</span>
                </button>
              </li>
            );
          })}
        </ul>

        {/* What the three say about you (lib/ratings/profile.js). OVR is
            earned from points in any of them, so they are where your
            points come from — this puts that in words, with the one
            thing that would move the weakest. Each line opens that
            number's breakdown. */}
        {!settling && (
          <div className="ratings-ledger-focus">
            {focus.best ? <>
              <button type="button" className="ratings-focus-row" onClick={() => setActiveBreakdown(focus.best.id)}>
                <span className="ratings-focus-k">Best at</span>
                <span className="ratings-focus-v">{focus.best.label}</span>
              </button>
              <button type="button" className="ratings-focus-row" onClick={() => setActiveBreakdown(focus.workOn.id)}>
                <span className="ratings-focus-k">Work on</span>
                <span className="ratings-focus-v">{focus.workOn.label}</span>
                <span className="ratings-focus-step">{focus.workOn.step.text}</span>
              </button>
            </> : (
              <p className="ratings-focus-start">Use Track, Health or Social on a day and its number goes up.</p>
            )}
          </div>
        )}
        </div>
      </div>

      {activeBreakdown && (
        <BreakdownModal
          S={S}
          category={activeBreakdown}
          onClose={() => setActiveBreakdown(null)}
          onTakeCheck={() => {
            const next = activeBreakdown;
            setActiveBreakdown(null);
            setActiveCheck(next);
          }}
        />
      )}

      {ActiveCheckCmp && update && (
        <ActiveCheckCmp
          S={S}
          update={update}
          onClose={() => setActiveCheck(null)}
        />
      )}

      {menu && (
        <div
          className="hub-module-menu"
          style={{ left: Math.min(menu.x, window.innerWidth - 230), top: Math.min(menu.y, window.innerHeight - 120) }}
          onPointerDown={e => e.stopPropagation()}
          role="menu"
        >
          <div className="hub-module-menu-head">Ratings</div>
          <button
            type="button"
            className="hub-module-menu-row"
            onClick={() => { setTransparent(!transparent); setMenu(null); }}
            role="menuitemcheckbox"
            aria-checked={transparent}
          >
            <span className="hub-module-menu-label">Transparent background</span>
            <span className={`hub-switch${transparent ? ' is-on' : ''}`} aria-hidden="true">
              <span className="hub-switch-knob" />
            </span>
          </button>
        </div>
      )}
    </>
  );
}

function BreakdownModal({ S, category, onClose, onTakeCheck }) {
  const meta = CATEGORIES.find(c => c.id === category) || { label: category, icon: '·' };
  const score = (S?.ratings || {})[category] || 1;
  const overall = useOverallWord();
  const t = tier(score);
  // By the rules in force, with what the server counted with, so the rows add up to the number shown.
  const climb = climbOf(S);
  const rows = climb ? climbBreakdown(S, category, climb) : categoryBreakdown(S, category, ratingCtx(S));
  const totalPoints = rows.reduce((sum, r) => sum + (r.points || 0), 0);
  const step = nextStep(S, category, { today: getTodayStr() });

  const checkCfg = climb ? null : SELF_CHECKS[category];
  const lastResult = checkCfg ? S?.[checkCfg.stateKey] : null;
  const cooldownActive = isCooldownActive(lastResult);
  const cooldownDaysLeft = daysUntilRetake(lastResult);

  return (
    // Portalled: the ratings panel lives in a sticky column, which is a
    // stacking context, so an overlay declared in place is painted under
    // the widget canvas no matter what its z-index says.
    <Overlay>
    <div
      className="modal-overlay open"
      {...backdropClose(() => onClose())}
    >
      <div className="modal" style={{ maxWidth: 420 }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 20, color: t.color }}>{meta.icon}</span>
          {meta.label}
          <span style={{
            marginLeft: 'auto',
            fontFamily: 'var(--mono)',
            fontSize: 26,
            color: t.color,
            fontVariantNumeric: 'tabular-nums',
          }}>{score}<span style={{ fontSize: 14, color: 'var(--text-muted)' }}>/99</span></span>
        </h3>
        <p style={{
          fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)',
          margin: '0 0 14px', lineHeight: 1.65, letterSpacing: 0.4,
        }}>
          {totalPoints.toFixed(1)} POINTS
        </p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((row, i) => {
            const pct = totalPoints > 0 ? (row.points / totalPoints) * 100 : 0;
            return (
              <li key={i} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '8px 10px', borderRadius: 6,
                border: '1px solid var(--border)',
                background: 'var(--card, rgba(255,255,255,0.04))',
              }}>
                <span style={{ flex: 1, fontFamily: 'var(--sans)', fontSize: 12.5 }}>
                  {row.label}
                  {row.hint && <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: 'var(--fs-floor)', marginTop: 2 }}>{row.hint}</span>}
                </span>
                <span style={{
                  fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)',
                  color: row.points > 0 ? 'var(--em-text)' : 'var(--text-muted)',
                  fontWeight: 700, minWidth: 50, textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                }}>
                  {row.points.toFixed(1)} pt
                </span>
                <span style={{
                  fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)',
                  color: 'var(--text-muted)',
                  minWidth: 36, textAlign: 'right',
                }}>{pct.toFixed(0)}%</span>
              </li>
            );
          })}
        </ul>
        <div className="ratings-next-step">
          <div className="ratings-next-step-k">Next step</div>
          <div className="ratings-next-step-v">{step.text}</div>
        </div>
        <p style={{
          fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)',
          marginTop: 14, lineHeight: 1.65, letterSpacing: 0.4,
        }}>
          {climb && <>Each number grows on the days you use that part of the app, and a day off never lowers it. </>}
          Points in any of the three raise your {overall}. Your best number counts in full, the next half, the last a third.
          Friends see a copy worked out on our server, so editing your local data won't change what they see.
        </p>

        {checkCfg && onTakeCheck && (
          <div style={{
            marginTop: 12, padding: '10px 12px',
            borderRadius: 8,
            background: 'rgba(var(--em-rgb), 0.08)',
            border: '1px solid rgba(var(--em-rgb), 0.32)',
          }}>
            <div style={{
              fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', letterSpacing: 1.2,
              textTransform: 'uppercase', color: 'var(--em-text)', fontWeight: 700,
              marginBottom: 4,
            }}>{checkCfg.ctaTitle}</div>
            <div style={{
              fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)', color: 'var(--text-muted)',
              lineHeight: 1.55, marginBottom: 10,
            }}>
              {cooldownActive
                ? `Already taken — re-takeable in ${cooldownDaysLeft} day${cooldownDaysLeft === 1 ? '' : 's'}.`
                : checkCfg.blurb}
            </div>
            <button
              type="button"
              onClick={onTakeCheck}
              disabled={cooldownActive}
              style={{
                padding: '7px 12px', borderRadius: 6,
                background: cooldownActive ? 'transparent' : 'var(--em)',
                color: cooldownActive ? 'var(--text-muted)' : 'var(--em-on, #fff)',
                border: cooldownActive ? '1px solid var(--border)' : '1px solid var(--em)',
                fontFamily: 'var(--mono)', fontSize: 'var(--fs-floor)',
                letterSpacing: 1.2, textTransform: 'uppercase', fontWeight: 700,
                cursor: cooldownActive ? 'not-allowed' : 'pointer',
              }}
            >
              {lastResult?.result
                ? (cooldownActive ? `Locked · last result ${lastResult.result}` : `Retake (last: ${lastResult.result})`)
                : 'Take the check'}
            </button>
          </div>
        )}

        <div className="modal-actions">
          <button className="btn btn-primary" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
    </Overlay>
  );
}
