import type { Metadata } from 'next';
import LearnMorePage from '../../views/LearnMorePage';

export const metadata: Metadata = {
  title: 'User Guide | PeerDex',
  description: 'User guide for connecting an EOA, creating a Moss wallet, installing PeerDex, enabling it in Settings, and placing a first order.',
};

export default function UserGuideRoute() {
  return <LearnMorePage />;
}
