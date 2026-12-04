// Managed file. Edit it in sirloinbh/project-standards templates/msw/frontend/src/test/
import { http, HttpResponse } from 'msw';
import { describe, expect, test } from 'vitest';

import { contractHandlers, contractResponse, overrideResponder, sample, setupContractApi, successStatus, takeUnhandledRequests } from './contract-api';

describe('sample', () => {
  test('uses examples, enums and the smallest value of each type', () => {
    const components = {
      Goal: {
        type: 'object',
        properties: { id: { type: 'integer', minimum: 1 }, done: { type: 'boolean' } },
      },
    };
    expect(sample({ type: 'string', example: 'Squat' })).toBe('Squat');
    expect(sample({ type: 'string', enum: ['weight', 'reps'] })).toBe('weight');
    expect(sample({ type: 'string', format: 'date' })).toBe('2026-01-01');
    expect(sample({ type: ['integer', 'null'] })).toBe(0);
    expect(sample({ type: 'array', items: { type: 'string' } })).toEqual([]);
    expect(sample({ $ref: '#/components/schemas/Goal' }, components)).toEqual({
      id: 1,
      done: false,
    });
    expect(sample({ anyOf: [{ type: 'null' }, { type: 'string' }] })).toBe('');
  });
});

describe('override status', () => {
  test('successStatus is the first 2xx status of the contract, 200 when there is none', () => {
    expect(successStatus({ responses: { '400': {}, '201': {} } })).toBe(201);
    expect(successStatus({ responses: { '204': {} } })).toBe(204);
    expect(successStatus({ responses: { '404': {} } })).toBe(200);
    expect(successStatus({})).toBe(200);
  });

  test('an override keeps the contract status, and 204 carries no body', async () => {
    const created = overrideResponder({ id: 1 }, 201)();
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ id: 1 });
    const removed = overrideResponder(undefined, 204)();
    expect(removed.status).toBe(204);
    expect(removed.body).toBeNull();
  });
});

describe('contract mock server', () => {
  const api = setupContractApi();

  test('answers a contract operation on a relative URL, as screens call it', async () => {
    // The status comes from the contract; a body comes from its response schema, or from an override.
    const response = await fetch('/api/health');
    expect(response.status).toBe(200);
  });

  test('an override replaces one response for the current test only', async () => {
    api.use(...contractHandlers({ 'GET /api/health': { status: 'override' } }));
    const overridden = await fetch('/api/health');
    expect(overridden.status).toBe(200); // the contract's status for this operation
    expect(await overridden.json()).toEqual({ status: 'override' });
    api.use(http.get('/api/health', () => HttpResponse.json({ status: 'inline' })));
    expect(await (await fetch('/api/health')).json()).toEqual({ status: 'inline' });
  });

  test('emptyBody answers operations whose contract response has no JSON body', async () => {
    // A synthetic operation: whether the app's own routes have response schemas must not matter here.
    const noBody = { responses: { '200': {} } };
    expect(await contractResponse(noBody, { emptyBody: [] })().json()).toEqual([]);
    expect(contractResponse(noBody, {})().body).toBeNull();
    const withBody = { responses: { '200': { content: { 'application/json': { schema: { type: 'array' } } } } } };
    expect(await contractResponse(withBody, { emptyBody: ['unused'] })().json()).toEqual([]);
  });

  test('after a test with overrides, the next test gets the contract handlers back', async () => {
    const response = await fetch('/api/health');
    expect(response.status).toBe(200);
    // Neither the override nor the inline handler of the earlier tests answers.
    const text = await response.text();
    expect(text).not.toContain('override');
    expect(text).not.toContain('inline');
  });

  test('a request the contract does not have rejects and is reported to fail the test', async () => {
    await expect(fetch('/api/not-in-the-contract')).rejects.toThrow();
    // setupContractApi's afterEach throws on these; taking them here keeps this test green.
    const found = takeUnhandledRequests();
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('/api/not-in-the-contract');
  });
});
