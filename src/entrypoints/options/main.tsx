import { render } from 'preact';
import { OptionsApp } from './App';
import '../../ui/pages.css';
import './style.css';

const root = document.getElementById('app');
if (root) {
  render(<OptionsApp />, root);
}
