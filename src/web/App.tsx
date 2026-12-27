import type { ReactNode } from 'react';
import { DeviceScreen, JoinScreen } from './entry';
import { HomeScreen } from './home';
import { MainScreen } from './MainScreen';
import type { Route } from './route';
import { useRoute } from './route';
import { Safely, StartOver } from './Safely';

export function App() {
  const route = useRoute();
  return <Safely on={route} what="The whole app stopped" instead={(failure) => <StartOver failure={failure} />}>{screenAt(route)}</Safely>;
}

/** To try out whether anyone hears of it when the app breaks. */
function Oops(): never {
  throw new TypeError('Only a test, from /oops');
}

function screenAt(route: Route): ReactNode {
  switch (route.at) {
    case 'home':
      return <HomeScreen codes={route.codes} />;
    case 'join':
      return <JoinScreen key={route.group + route.code} {...route} />;
    case 'device':
      return <DeviceScreen key={route.group + route.code} {...route} />;
    case 'group':
      return <MainScreen group={route.group} channel={route.channel} />;
    case 'oops':
      return <Oops />;
    case 'start':
      return <MainScreen group={null} channel={null} />;
  }
}
