import { GroupScreen } from './GroupScreen';
import { DeviceScreen, JoinScreen, StartScreen } from './entry';
import { HomeScreen } from './home';
import { useRoute } from './route';

export function App() {
  const route = useRoute();
  switch (route.at) {
    case 'start':
      return <StartScreen />;
    case 'home':
      return <HomeScreen code={route.code} />;
    case 'join':
      return <JoinScreen key={route.group + route.code} {...route} />;
    case 'device':
      return <DeviceScreen key={route.code} code={route.code} />;
    case 'group':
      return <GroupScreen key={route.group} id={route.group} channel={route.channel} />;
  }
}
