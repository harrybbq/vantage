/**
 * Settings › Appearance's one line about background pictures: where they
 * are set. There is nothing to set here, because a picture belongs to a
 * page (lib/backgrounds/pages.js) and is chosen while looking at it.
 * Shared by the console's Appearance and the climb's.
 */
import Icon from '../components/Icon';

export default function BackgroundLine() {
  return (
    <p className="cx-t13 cx-muted cx-bg-line" data-testid="cx-bg-line">
      <Icon name="image" size={16} strokeWidth={1.75} />
      <span>Each page can have a picture of yours behind it. Set it with the picture button at the top of that page.</span>
    </p>
  );
}
