import { socket } from '../socket';

export const performInstantDemoLogout = ({ user, logout, navigate }) => {
  ['userInfo', 'token', 'authToken', 'demoToken', `lastRead_${user?._id || ''}`].forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });
  socket.disconnect();
  logout();
  navigate('/', { replace: true });
};
