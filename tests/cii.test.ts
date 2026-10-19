import { describe, expect, it } from 'vitest';
import { toCii } from '../src/cii';
import { ciiXsd, schematron } from './conformance';
import { ALL_VALID } from './fixtures';

// Generated CII checked with the official D16B schema and CEN EN 16931 CII Schematron.
describe.each(Object.entries(ALL_VALID))('CII: %s', (_name, invoice) => {
  const { xml } = toCii({ ...invoice, profile: 'en16931' });
  it('is valid against the CII D16B schema', async () => {
    expect(await ciiXsd(xml)).toEqual([]);
  });
  it('passes the CEN EN 16931 CII Schematron', () => {
    expect(schematron('en16931-cii.sef.json', xml).filter((f) => f.flag === 'fatal')).toEqual([]);
  });
});
