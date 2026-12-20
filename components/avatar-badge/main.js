import Component from '../component.js';
import { isHttpUrl } from '../../js/util.js';

/**
 * A round avatar: the picture when there is one that loads, otherwise a letter on a coloured circle
 * (the colour is the --avatar-bg custom property). Announces `avatar-error` when a picture cannot load
 * and `avatar-load` when one does.
 */
export default class AvatarBadge extends Component {
  /** The letter (or short text) shown when there is no picture. */
  set Letter(text) { this.DataRef.letter.textContent = text ?? ''; }

  /** The picture's address; anything but an http(s) URL shows the letter instead. */
  set Src(url) {
    const { img, letter } = this.DataRef;
    const src = isHttpUrl(url) ? url : '';
    if (src === (img.getAttribute('src') ?? '')) return; // same picture: keep its state (a failed one stays a letter)
    img.hidden = !src;
    letter.hidden = Boolean(src);
    if (src) img.src = src;
    else img.removeAttribute('src');
  }

  ComponentReady() {
    const { img, letter } = this.DataRef;
    // A picture that cannot load falls back to the letter, so a broken image never shows.
    img.addEventListener('error', () => {
      if (!img.getAttribute('src')) return;
      img.hidden = true;
      letter.hidden = false;
      this.Emit('avatar-error');
    });
    img.addEventListener('load', () => this.Emit('avatar-load'));
  }
}
