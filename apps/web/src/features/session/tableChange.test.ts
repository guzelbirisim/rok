import type { SeatView } from '@rok/shared';
import { describe, expect, it } from 'vitest';
import { type Table, tableChange } from './tableChange';

const seat = (id: string, user: string | null, connected = true): SeatView => ({
  id,
  team: id,
  role: 'player',
  label: id,
  clock: id,
  user: user ? { id: user, name: user, avatarUrl: '' } : null,
  ready: false,
  connected,
});
const table = (status: Table['status'], seats: SeatView[], yourSeats = ['w']): Table => ({ id: 's1', status, seats, yourSeats });

describe('tableChange', () => {
  it('hears the game start only for a seated viewer', () => {
    const waiting = table('waiting', [seat('w', 'me'), seat('b', 'bob')]);
    const active = table('active', [seat('w', 'me'), seat('b', 'bob')]);
    expect(tableChange(waiting, active)).toEqual({ sound: 'gameStart' });
    expect(tableChange({ ...waiting, yourSeats: [] }, { ...active, yourSeats: [] })).toBeNull();
    expect(tableChange(waiting, { ...active, id: 's2' })).toBeNull();
  });

  it('hears another player sit down, not yourself', () => {
    const empty = table('waiting', [seat('w', null), seat('b', null)], []);
    const mine = table('waiting', [seat('w', 'me'), seat('b', null)]);
    expect(tableChange(empty, mine)).toBeNull();
    expect(tableChange(mine, table('waiting', [seat('w', 'me'), seat('b', 'bob')]))).toEqual({ sound: 'joined' });
  });

  it('reports an opponent whose page dropped, not a reconnect or a new player in the seat', () => {
    const on = table('active', [seat('w', 'me'), seat('b', 'bob')]);
    expect(tableChange(on, table('active', [seat('w', 'me'), seat('b', 'bob', false)]))).toEqual({ dropped: ['b'] });
    expect(tableChange(on, table('active', [seat('w', 'me', false), seat('b', 'bob')]))).toBeNull();
    expect(tableChange(table('active', [seat('w', 'me'), seat('b', 'bob', false)]), on)).toBeNull();
    expect(tableChange(on, table('active', [seat('w', 'me'), seat('b', 'sub', false)]))).toBeNull();
  });
});
