/**
 * The blood bank list asks the server which banks can supply the request.
 * It must work from that answer alone: the server never sends unit counts.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('lucide-react-native', () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => null) }));
jest.mock('../src/components/BannerCarousel', () => () => null);
jest.mock('../src/store/AppStore', () => ({ useStore: () => ({}), newId: () => 'x' }));
jest.mock('../src/components/T', () => {
  const { Text } = require('react-native');
  return ({ children }: any) => <Text>{children}</Text>;
});
jest.mock('../src/components/ui', () => {
  const { Text } = require('react-native');
  const nothing = () => null;
  return {
    AppBar: nothing, BottomBar: nothing, Chip: nothing, Field: nothing, InfoRow: nothing, RadioDot: nothing, Section: nothing, StatusBadge: nothing, Timeline: nothing,
    Button: ({ title, onPress }: any) => <Text onPress={onPress}>{title}</Text>,
  };
});

import { Text } from 'react-native';
import { BloodBanksScreen } from '../src/screens/blood';

const params = { group: 'O+', component: 'Platelets', units: 2, urgency: 'Urgent' };
const navigate = jest.fn();
let screen: ReactTestRenderer;

const texts = () => screen.root.findAllByType(Text).map((t) => [t.props.children].flat().join(''));
const press = (title: string) => act(async () => screen.root.findAllByType(Text).find((t) => t.props.children === title)!.props.onPress());
async function open(answer: () => Promise<any>) {
  (globalThis as any).fetch = jest.fn(answer);
  await act(async () => {
    screen = create(<BloodBanksScreen navigation={{ navigate }} route={{ params }} />);
  });
}
const reply = (data: any[]) => async () => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });

beforeEach(() => navigate.mockReset());
afterEach(() => act(() => screen.unmount()));

test('shows each bank’s live answer, available banks first', async () => {
  await open(reply([
    { id: 'n1', name: 'None Bank', hasGroup: false, canSupply: false, accepting: true },
    { id: 'n2', name: 'Few Bank', hasGroup: true, canSupply: false, accepting: true },
    { id: 'n3', name: 'Closed Bank', hasGroup: true, canSupply: false, accepting: false },
    { id: 'n4', name: 'Plasma Bank', hasGroup: true, canSupply: true, accepting: true, components: ['Plasma (FFP)'] },
    { id: 'n5', name: 'Ready Bank', hasGroup: true, canSupply: true, accepting: true, components: ['Platelets'] },
  ]));
  expect((globalThis as any).fetch.mock.calls[0][0]).toMatch(/\/public\/catalog\/blood-banks\?group=O%2B&units=2$/);
  const t = texts();
  for (const word of ['Not available', 'Not enough units', 'Not taking requests', 'No platelets', 'Available']) expect(t).toContain(word);
  expect(t.indexOf('Ready Bank')).toBeLessThan(t.indexOf('None Bank'));
  expect(t.filter((x) => x === 'Request')).toHaveLength(1);

  await press('Request');
  expect(navigate).toHaveBeenCalledWith('BloodRaise', { ...params, bankId: 'n5', bankName: 'Ready Bank' });
});

test('when no bank can supply it, says so and can check again', async () => {
  await open(reply([{ id: 'n1', name: 'None Bank', hasGroup: false, canSupply: false, accepting: true }]));
  expect(texts().join(' ')).toContain('No blood bank can supply this right now');
  await press('Check again');
  expect((globalThis as any).fetch).toHaveBeenCalledTimes(2);
});

test('offline: says it could not check, never “Not available”, and can retry', async () => {
  await open(async () => {
    throw new Error('offline');
  });
  expect(texts()).toContain('Couldn’t check availability');
  expect(texts()).not.toContain('Not available');
  (globalThis as any).fetch = jest.fn(reply([{ id: 'n5', name: 'Ready Bank', hasGroup: true, canSupply: true, accepting: true }]));
  await press('Try again');
  expect(texts()).toContain('Available');
});
