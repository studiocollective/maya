import './index.css';
import { mountApp } from './data/controllers/app/app';

const root = document.getElementById('root');
if (root) mountApp(root);
