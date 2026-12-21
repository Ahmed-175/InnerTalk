import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeAnnotationMenuPosition } from '../src/annPos.mjs';

const VP = { width: 1440, height: 900 };

test('middle message: menu below, not covering the message', () => {
  const rect = { top: 300, bottom: 420, left: 400, right: 1100 };
  const p = computeAnnotationMenuPosition(rect, VP, true);
  assert.equal(p.placement, 'below');
  assert.equal(p.top, 428);
  assert.ok(p.top >= rect.bottom);
  assert.ok(p.top + p.maxHeight <= VP.height - 8);
});

test('bottom message: flips above instead of clipping', () => {
  const rect = { top: 760, bottom: 880, left: 400, right: 1100 };
  const p = computeAnnotationMenuPosition(rect, VP, true);
  assert.equal(p.placement, 'above');
  assert.ok(p.top + p.maxHeight <= rect.top - 8, 'menu ends above the message');
  assert.ok(p.top >= 8);
});

test('top message: below with space to spare', () => {
  const rect = { top: 12, bottom: 90, left: 400, right: 1100 };
  const p = computeAnnotationMenuPosition(rect, VP, true);
  assert.equal(p.placement, 'below');
  assert.equal(p.top, 98);
});

test('RTL anchors menu right edge to message; LTR anchors left edge', () => {
  const rect = { top: 300, bottom: 420, left: 400, right: 1100 };
  const rtl = computeAnnotationMenuPosition(rect, VP, true);
  assert.equal(rtl.left + rtl.width, 1100);
  const ltr = computeAnnotationMenuPosition(rect, VP, false);
  assert.equal(ltr.left, 400);
});

test('horizontal clamp inside narrow viewport', () => {
  const rect = { top: 100, bottom: 200, left: 1500, right: 1700 };
  const p = computeAnnotationMenuPosition(rect, { width: 800, height: 900 }, true);
  assert.ok(p.left >= 8);
  assert.ok(p.left + p.width <= 800 - 8);
});

test('cramped viewport: still inside bounds with scrollable height', () => {
  const rect = { top: 120, bottom: 210, left: 100, right: 600 };
  const p = computeAnnotationMenuPosition(rect, { width: 800, height: 320 }, true);
  assert.ok(p.top >= 8);
  assert.ok(p.top + p.maxHeight <= 320 - 8, `menu fits: top=${p.top} maxHeight=${p.maxHeight}`);
  assert.ok(p.maxHeight >= 80);
});

test('actual-height anchoring above: menu bottom sits just above message', () => {
  const rect = { top: 700, bottom: 860, left: 100, right: 600 };
  const p = computeAnnotationMenuPosition(rect, VP, false, 330, 180);
  assert.equal(p.placement, 'above');
  assert.equal(p.top + p.maxHeight, 700 - 8);
});
