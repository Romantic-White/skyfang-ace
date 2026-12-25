import './styles.css';
import { SkyfangApp } from './ui/app';

const root = document.querySelector<HTMLElement>('#app');
if (root) {
  new SkyfangApp(root);
}
