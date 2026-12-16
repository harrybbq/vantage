/**
 * Console Friends page (the 'friends' route): Social › People in the
 * three sections (shell/nav.js). Friends and Messages were two tabs on
 * this route; since 2026-12-08 they are one list.
 *
 * Same FriendsRail as classic, mounted whole: requests, safety notices,
 * messages, report and block, the handle claim. Only the page around it
 * is new, and the rail is restyled from outside through the scoped token
 * bridge in sweep.css (.cx-sweep-scope). No data path is forked, so a fix
 * to the rail lands here too.
 */
import { Sheet } from '../ui';
import People from './People';
import './conversation.css';
import FriendsRail from '../../../components/friends/FriendsRail';

/** A friend's card, as a sheet: under the list it opened off screen on a phone. */
function CardSheet({ title, onClose, children }) {
  return (
    <Sheet title={title} onClose={onClose} className="cx-pp-card" testId="cx-pp-card-sheet" width={480}>
      <div className="cx-sweep-scope">{children}</div>
    </Sheet>
  );
}

/**
 * Social › People: friends and messages as one list (People.jsx). The
 * rail is still classic's FriendsRail, which owns every hook and handler;
 * it is handed the list to draw and a sheet for the friend card. Old
 * links to the Friends or the Messages view both land here.
 */
export default function ConsoleFriends({ userId, onOpenPaywall }) {
  return (
    <section className="section active cx-page cx-sweep-page cx-sweep-friends">
      <div className="cx-sweep-scope cx-sweep-rail">
        <FriendsRail userId={userId} onUpgrade={() => onOpenPaywall?.('friends')} layout="page" hideTabs
                     peopleView={People} cardSheet={CardSheet} />
      </div>
    </section>
  );
}
