// The name box with its dice.
import { NAME_MAX, cleanName, randomName } from '@gursha/protocol';
import { useState } from 'react';

const PIPS = [[8, 8], [16, 8], [12, 12], [8, 16], [16, 16]] as const;

export function NameField({ name, onChange }: { name: string; onChange(name: string): void }) {
  // what is in the box; `name` is the last usable one
  const [draft, setDraft] = useState(name);
  const [rolls, setRolls] = useState(0);
  const type = (value: string) => {
    setDraft(value);
    const clean = cleanName(value);
    if (clean) onChange(clean);
  };
  const roll = () => {
    const next = randomName(name);
    setDraft(next);
    onChange(next);
    setRolls(rolls + 1);
  };
  return (
    <div className="namefield">
      <label htmlFor="name">Your name</label>
      <div>
        <input id="name" value={draft} maxLength={NAME_MAX} autoComplete="off" spellCheck={false} enterKeyHint="done" onChange={(e) => type(e.target.value)} onBlur={() => setDraft(name)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        <button type="button" className="dice" aria-label="Random name" title="Random name" onClick={roll}>
          {/* a new key restarts the spin */}
          <svg key={rolls} className={rolls ? 'roll' : ''} viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
            <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#fff6df" stroke="#2b1210" strokeWidth="2.5" />
            {PIPS.map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="#e8452c" />
            ))}
          </svg>
        </button>
      </div>
    </div>
  );
}
