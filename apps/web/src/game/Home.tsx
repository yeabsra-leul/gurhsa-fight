import type { Level } from '@gursha/ai';
import type { VariantId } from '@gursha/core';
import './game.css';
import { NameField } from './NameField';
import { LEVELS, LEVEL_INFO, VARIANT_IDS, VARIANT_INFO, type Prefs } from './prefs';

interface Props {
  name: string;
  onName(name: string): void;
  prefs: Prefs;
  onChange(p: Prefs): void;
  onPlay(): void;
  onFriend(): void;
}

export function Home({ name, onName, prefs, onChange, onPlay, onFriend }: Props) {
  return (
    <div className={`home mode-${prefs.variant}`}>
      <h1 className="logo">Gursha Fight</h1>
      <p className="tag">Feed the other person before they feed you.</p>
      <NameField name={name} onChange={onName} />
      <button className="play" onClick={onPlay} autoFocus>
        Play
      </button>
      <fieldset>
        <legend>Computer</legend>
        <div className="seg" role="radiogroup" aria-label="Difficulty">
          {LEVELS.map((l: Level) => (
            <button key={l} role="radio" aria-checked={prefs.difficulty === l} className={prefs.difficulty === l ? 'on' : ''} onClick={() => onChange({ ...prefs, difficulty: l })}>
              {LEVEL_INFO[l]}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Game</legend>
        <div className="seg" role="radiogroup" aria-label="Variant">
          {VARIANT_IDS.map((v: VariantId) => (
            <button key={v} role="radio" aria-checked={prefs.variant === v} className={prefs.variant === v ? 'on' : ''} onClick={() => onChange({ ...prefs, variant: v })}>
              <span aria-hidden="true">{VARIANT_INFO[v].icon}</span> {VARIANT_INFO[v].name}
            </button>
          ))}
        </div>
        <p className="blurb">{VARIANT_INFO[prefs.variant].blurb}</p>
      </fieldset>
      <button className="friend" onClick={onFriend}>
        Challenge a friend
      </button>
      <p className="blurb">You send a link, they play you: {VARIANT_INFO[prefs.variant].name}.</p>
    </div>
  );
}
