/**
 * /app/reward/studio (route key `reward-studio`): the Reward Studio now lives on "When it's full" (card spec §2.1).
 * Old links and bookmarks land on its Celebration tile.
 */
import { useEffect } from 'react';
import { navigate } from '../../lib/router';

export default function RewardStudioRedirect() {
  useEffect(() => { navigate('/app/reward#celebration', { replace: true }); }, []);
  return <p aria-busy="true">Opening When it’s full…</p>;
}
