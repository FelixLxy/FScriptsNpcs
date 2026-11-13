import { useGame } from './store/game';
import MainMenu from './screens/MainMenu';
import WeekendSetup from './screens/WeekendSetup';
import RaceControl from './screens/RaceControl';
import CareerScreen from './screens/CareerScreen';
import ChampionshipScreen from './screens/ChampionshipScreen';
import ArchiveScreen from './screens/ArchiveScreen';
import StatsScreen from './screens/StatsScreen';
import SettingsScreen from './screens/SettingsScreen';
import DebriefScreen from './screens/DebriefScreen';

export default function App() {
  const g = useGame();
  switch (g.screen) {
    case 'setup': return <WeekendSetup />;
    case 'weekend': return g.sim ? <RaceControl /> : <MainMenu />;
    case 'career': return <CareerScreen />;
    case 'championship': return <ChampionshipScreen />;
    case 'archive': return <ArchiveScreen />;
    case 'stats': return <StatsScreen />;
    case 'settings': return <SettingsScreen />;
    case 'debrief': return <DebriefScreen />;
    default: return <MainMenu />;
  }
}
