import { useState, useEffect, useCallback } from 'react';
import { useMoney } from '../lib/money/MoneyContext';
import { Command } from 'cmdk';
import { motion, AnimatePresence } from 'framer-motion';
import { backdropClose } from '../utils/backdropClose';
import Icon from './Icon';
import { listAcceptedFriends } from '../lib/friends/queries';
import { shownVisions } from '../lib/visions/derive';
import { openSoon } from '../lib/openSoon';

function KbdHint({ keys }) {
  return (
    <div style={{ display: 'flex', gap: '3px', flexShrink: 0 }}>
      {keys.map(k => (
        <kbd key={k} style={{
          padding: '1px 5px', borderRadius: '4px', fontSize: 'var(--fs-floor)',
          fontFamily: 'var(--mono)', background: 'rgba(255,255,255,.1)',
          border: '1px solid rgba(255,255,255,.18)', color: 'rgba(255,255,255,.55)',
        }}>{k}</kbd>
      ))}
    </div>
  );
}

const GROUP = {
  '--cmdk-group-heading-color': 'rgba(255,255,255,.35)', '--cmdk-group-heading-font-size': '10px',
  '--cmdk-group-heading-letter-spacing': '1px', '--cmdk-group-heading-padding': '6px 14px 4px', fontFamily: 'var(--mono)',
};

/** `id` tells two rows with the same name apart; `words` are other names it answers to. */
function Cmd({ label, hint, onSelect, id, words }) {
  return (
    <Command.Item
      onSelect={onSelect}
      value={id ? `${label} ${id}` : undefined}
      keywords={words}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '9px 14px', cursor: 'pointer', borderRadius: '9px',
        fontFamily: 'var(--mono)', fontSize: '12px',
        gap: '10px',   // no colour here: the box is dark in both themes, so the ink is index.css's, not --text
      }}
    >
      <span>{label}</span>
      {hint && <KbdHint keys={hint} />}
    </Command.Item>
  );
}

/**
 * Friends by name. They are not in S, so they are asked for once somebody
 * has typed, and kept for five minutes.
 */
const kept = { userId: null, at: 0, list: [] };
function useFriendNames(userId, wanted) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!userId || !wanted) return undefined;
    if (kept.userId === userId && Date.now() - kept.at < 300_000) { setList(kept.list); return undefined; }
    let live = true;
    listAcceptedFriends(userId).then(rows => {
      Object.assign(kept, { userId, at: Date.now(), list: (rows || []).map(f => ({ id: f.id, name: f.display_name || `@${f.handle}`, handle: f.handle || '' })) });
      if (live) setList(kept.list);
    }).catch(() => {});
    return () => { live = false; };
  }, [userId, wanted]);
  return list;
}

/**
 * `sections`: the console and the climb, which have three sections and
 * their own names for things. `onOpenHonours` opens the honours of the
 * design in use.
 */
export default function CommandPalette({ open, onClose, navigate, openModal, S, userId = null, sections = false, onOpenHonours }) {
  const moneyOn = useMoney();   // Money is the owner's only
  const [search, setSearch] = useState('');

  // Reset search on open
  useEffect(() => { if (open) setSearch(''); }, [open]);

  // Esc closes the search, and only the search. First to hear it (capture, on
  // the window), so a form left open underneath doesn't take it for its own.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => {
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const go = useCallback((fn) => { fn(); onClose(); }, [onClose]);

  const q = search.trim().toLowerCase(), typed = q.length > 1;
  const has = text => typed && String(text || '').toLowerCase().includes(q);
  const friendList = useFriendNames(userId, open && typed);
  const achievements = (S?.achievements || []).filter(a => has(a?.name));
  const shopItems = (S?.shopItems || []).filter(i => has(i?.name));
  const holidays = (S?.holidays || []).filter(h => has(h?.dest));
  const habits = (S?.habits || []).filter(h => h && has(h.name));
  const friends = friendList.filter(f => has(f.name) || has(f.handle));
  const honours = typed && S ? shownVisions(S).filter(v => has(v.title)) : [];

  const toRating = () => go(() => { openSoon('rating'); navigate('hub'); });
  const toHonours = () => go(() => onOpenHonours?.());

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.12 }}
          style={{
            position: 'fixed', inset: 0, zIndex: 4000,
            background: 'rgba(0,0,0,.6)', backdropFilter: 'blur(6px)',
            display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
            paddingTop: '12vh',
          }}
          {...backdropClose(() => onClose())}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: -10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: -10 }}
            transition={{ duration: 0.14 }}
            style={{ width: '90%', maxWidth: '560px' }}
          >
            <Command
              label="Command palette"
              style={{
                background: 'rgba(18,24,20,.97)', border: '1px solid rgba(255,255,255,.15)',
                borderRadius: '16px', overflow: 'hidden',
                boxShadow: '0 24px 80px rgba(0,0,0,.5)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid rgba(255,255,255,.08)', gap: '10px' }}>
                <span style={{ color: 'rgba(255,255,255,.4)', display: 'inline-flex' }}><Icon name="search" size={15} /></span>
                <Command.Input
                  value={search}
                  onValueChange={setSearch}
                  placeholder={sections ? 'Search your goals, habits, friends, trips…' : 'Search commands, achievements, trips…'}
                  style={{
                    flex: 1, background: 'none', border: 'none', outline: 'none',
                    fontFamily: 'var(--mono)', fontSize: '13px', color: '#fff',
                  }}
                  autoFocus
                />
                <KbdHint keys={['Esc']} />
              </div>

              <Command.List style={{ maxHeight: '380px', overflowY: 'auto', padding: '8px' }}>
                <Command.Empty style={{ padding: '20px', textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '12px', color: 'rgba(255,255,255,.35)' }}>
                  No results
                </Command.Empty>

                <Command.Group heading="Navigate" style={GROUP}>
                  <Cmd label="Go to Hub" hint={['1']} onSelect={() => go(() => navigate('hub'))} />
                  {sections ? (
                    /* The console's three sections (design/console/shell/nav.js): every tab by the name it has there. */
                    <>
                      <Cmd label="Go to Calendar" hint={['3']} onSelect={() => go(() => navigate('track'))} />
                      <Cmd label="Go to Goals" hint={['2']} onSelect={() => go(() => navigate('achievements'))} />
                      {moneyOn && <Cmd label="Go to Money" onSelect={() => go(() => navigate('achievements', 'savings'))} />}
                      <Cmd label="Go to Rewards" hint={['4']} onSelect={() => go(() => navigate('shop'))} />
                      <Cmd label="Go to Food" onSelect={() => go(() => navigate('diet'))} />
                      <Cmd label="Go to Vitals" onSelect={() => go(() => navigate('vitals'))} />
                      <Cmd label="Go to Habits" onSelect={() => go(() => navigate('habits'))} />
                      <Cmd label="Go to League" onSelect={() => go(() => navigate('leaderboard'))} />
                      <Cmd label="Go to Friends" onSelect={() => go(() => navigate('friends'))} />
                      <Cmd label="Go to Messages" onSelect={() => go(() => navigate('friends', 'messages'))} />
                      <Cmd label="Go to Settings" onSelect={() => go(() => navigate('settings'))} />
                      <Cmd label="Your rating" words={['ovr', 'prestige', 'track', 'health', 'social']} onSelect={toRating} />
                    </>
                  ) : (
                    <>
                      <Cmd label="Go to Achievements" hint={['2']} onSelect={() => go(() => navigate('achievements'))} />
                      <Cmd label="Go to Track" hint={['3']} onSelect={() => go(() => navigate('track'))} />
                      <Cmd label="Go to Shopping" hint={['4']} onSelect={() => go(() => navigate('shop'))} />
                      <Cmd label="Go to Holiday" hint={['5']} onSelect={() => go(() => navigate('holiday'))} />
                      {/* Classic's rating is the ledger on the Hub itself. */}
                      <Cmd label="Your rating" words={['ovr', 'prestige']} onSelect={() => go(() => navigate('hub'))} />
                    </>
                  )}
                  {onOpenHonours && <Cmd label="Honours" words={['visions', 'badges']} onSelect={toHonours} />}
                </Command.Group>

                <Command.Group heading="Actions" style={GROUP}>
                  <Cmd label={sections ? 'Add a widget' : 'Add Widget'} hint={['N']} onSelect={() => go(() => { navigate('hub'); setTimeout(() => openModal('addLinkModal'), 100); })} />
                  <Cmd label={sections ? 'New goal' : 'New Achievement'} hint={['N']} onSelect={() => go(() => { navigate('achievements'); setTimeout(() => openModal('addAchievementModal'), 100); })} />
                  <Cmd label={sections ? 'New tracker' : 'New Tracker'} hint={['N']} onSelect={() => go(() => { navigate('track'); setTimeout(() => openModal('addTrackerModal'), 100); })} />
                  {sections && <Cmd label="New habit" onSelect={() => go(() => { navigate('habits'); setTimeout(() => openModal('addHabitModal'), 100); })} />}
                  <Cmd label={sections ? 'Add a reward' : 'Add Shop Item'} hint={['N']} onSelect={() => go(() => { navigate('shop'); setTimeout(() => openModal('addShopModal'), 100); })} />
                  <Cmd label={sections ? 'Plan a trip' : 'Plan a Trip'} hint={['N']} onSelect={() => go(() => { navigate('holiday'); setTimeout(() => openModal('addHolidayModal'), 100); })} />
                  {/* The quick log is classic's: the newer Hubs lead with what is left to tick. */}
                  {!sections && <Cmd label="Log Today" onSelect={() => go(() => { navigate('hub'); setTimeout(() => document.querySelector('.quick-log-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150); })} />}
                </Command.Group>

                {friends.length > 0 && (
                  <Command.Group heading="Friends" style={GROUP}>
                    {friends.map(f => (
                      <Cmd key={f.id} id={f.id} label={f.name} words={[f.handle]} onSelect={() => go(() => { openSoon('friend', f.id); navigate('friends'); })} />
                    ))}
                  </Command.Group>
                )}

                {habits.length > 0 && (
                  <Command.Group heading="Habits" style={GROUP}>
                    {habits.map(h => (
                      <Cmd key={h.id} id={h.id} label={h.name} onSelect={() => go(() => { openSoon('habit', h.id); navigate('habits'); })} />
                    ))}
                  </Command.Group>
                )}

                {achievements.length > 0 && (
                  <Command.Group heading={sections ? 'Goals' : 'Achievements'} style={GROUP}>
                    {achievements.map(a => (
                      <Cmd key={a.id} id={a.id} label={`${a.icon} ${a.name}`} onSelect={() => go(() => navigate('achievements'))} />
                    ))}
                  </Command.Group>
                )}

                {shopItems.length > 0 && (
                  <Command.Group heading={sections ? 'Rewards' : 'Shopping'} style={GROUP}>
                    {shopItems.map(i => (
                      <Cmd key={i.id} id={i.id} label={i.name} onSelect={() => go(() => navigate('shop'))} />
                    ))}
                  </Command.Group>
                )}

                {holidays.length > 0 && (
                  <Command.Group heading="Trips" style={GROUP}>
                    {holidays.map(h => (
                      <Cmd key={h.id} id={h.id} label={`✈ ${h.dest}`} onSelect={() => go(() => navigate('holiday'))} />
                    ))}
                  </Command.Group>
                )}

                {honours.length > 0 && onOpenHonours && (
                  <Command.Group heading="Honours" style={GROUP}>
                    {honours.map(v => <Cmd key={v.id} id={v.id} label={v.title} onSelect={toHonours} />)}
                  </Command.Group>
                )}
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
