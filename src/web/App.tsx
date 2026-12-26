import { DeviceScreen, JoinScreen } from './entry';
import { HomeScreen } from './home';
import { MainScreen } from './MainScreen';
import { useRoute } from './route';

export function App() {
  const route = useRoute();
  switch (route.at) {
    case 'home':
      return <HomeScreen codes={route.codes} />;
    case 'join':
      return <JoinScreen key={route.group + route.code} {...route} />;
    case 'device':
      return <DeviceScreen key={route.group + route.code} {...route} />;
    case 'group':
      return <MainScreen group={route.group} channel={route.channel} />;
    case 'start':
      return <MainScreen group={null} channel={null} />;
  }
}
