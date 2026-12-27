import { MyData } from '../profile/MyData';
import { useMePlayer } from './useMePlayer';

/** FTP, weight and max heart rate: the same form as on the Profile screen. */
export function MyDataSection() {
  return <MyData mePlayer={useMePlayer()} plain />;
}
