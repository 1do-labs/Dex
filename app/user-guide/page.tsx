import type { Metadata } from 'next';
import LearnMorePage from '../../views/LearnMorePage';

export const metadata: Metadata = {
  title: 'Dex User Guide | 1Do',
  description: 'User guide for using Dex on 1Do with your own 7702-activated wallet: enable the app, sign an off-chain intent, and settle on-chain.',
};

export default function UserGuideRoute() {
  return <LearnMorePage />;
}
