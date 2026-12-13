/**
 * Deterministic brief revision diffing.
 *
 * `diff` (jsdiff) provides word-level text changes for overview fields while
 * structured item comparison handles requirement status transitions. The
 * result powers the shared client page and the workspace version history.
 */

import { diffWordsWithSpace } from 'diff';
import { REQUIREMENT_STATUS } from './reasonCodes.js';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function snapshotOf(version) {
  return version?.snapshot || version || {};
}

function overridesOf(version) {
  return version?.userOverrides || {};
}

function valueFrom(version, field) {
  const snapshot = snapshotOf(version);
  const overrides = overridesOf(version);
  if (field === 'projectTitle') {
    return overrides.projectTitle || snapshot.projectTitle || 'Untitled Project Brief';
  }
  if (field === 'definitionOfDone') {
    return overrides.definitionOfDone || snapshot.brief?.overview?.definitionOfDone?.value || 'To be confirmed';
  }
  return (
    overrides[field] ||
    snapshot.brief?.overview?.[field]?.value ||
    snapshot.brief?.overview?.[field] ||
    'To be confirmed'
  );
}

function isConfirmedLike(status) {
  return status === REQUIREMENT_STATUS.CONFIRMED || status === REQUIREMENT_STATUS.USER_CONFIRMED;
}

function itemText(item) {
  return item?.description || item?.text || item?.label || 'Untitled item';
}

function itemStatus(item) {
  return item?.status || 'unknown';
}

function diffWords(previousValue, currentValue) {
  const previous = String(previousValue || '');
  const current = String(currentValue || '');
  if (previous === current) return [];
  return diffWordsWithSpace(previous, current).map((part) => ({
    value: part.value,
    added: Boolean(part.added),
    removed: Boolean(part.removed)
  }));
}

function compareItems(previousSnapshot, currentSnapshot) {
  const previousItems = asArray(previousSnapshot.items);
  const currentItems = asArray(currentSnapshot.items);

  const previousById = new Map(previousItems.map((item) => [item.id, item]));
  const currentById = new Map(currentItems.map((item) => [item.id, item]));

  const resolved = [];
  const updated = [];
  const added = [];
  const stillOpen = [];

  for (const currentItem of currentItems) {
    const previousItem = previousById.get(currentItem.id);
    const currentStatus = itemStatus(currentItem);

    if (!previousItem) {
      added.push({
        id: currentItem.id,
        text: itemText(currentItem),
        status: currentStatus,
        category: currentItem.category
      });
      if (!isConfirmedLike(currentStatus)) {
        stillOpen.push({
          id: currentItem.id,
          text: itemText(currentItem),
          status: currentStatus,
          reasonText: currentItem.reasonText
        });
      }
      continue;
    }

    const previousStatus = itemStatus(previousItem);
    const previousText = itemText(previousItem);
    const currentText = itemText(currentItem);
    const statusChanged = previousStatus !== currentStatus;
    const textChanged = previousText !== currentText;

    if (!isConfirmedLike(previousStatus) && isConfirmedLike(currentStatus)) {
      resolved.push({
        id: currentItem.id,
        text: currentText,
        from: previousStatus,
        to: currentStatus,
        parts: diffWords(previousText, currentText)
      });
    } else if (statusChanged || textChanged) {
      updated.push({
        id: currentItem.id,
        text: currentText,
        previousText,
        from: previousStatus,
        to: currentStatus,
        parts: diffWords(previousText, currentText)
      });
    }

    if (!isConfirmedLike(currentStatus)) {
      stillOpen.push({
        id: currentItem.id,
        text: currentText,
        status: currentStatus,
        reasonText: currentItem.reasonText
      });
    }
  }

  // Items that disappeared because an answer replaced them are treated as
  // resolved when the previous state was open.
  for (const previousItem of previousItems) {
    if (currentById.has(previousItem.id)) continue;
    if (!isConfirmedLike(itemStatus(previousItem))) {
      resolved.push({
        id: previousItem.id,
        text: itemText(previousItem),
        from: itemStatus(previousItem),
        to: 'removed/resolved',
        parts: []
      });
    }
  }

  // Missing decisions: present in both means still open; absent now means it
  // was answered by the team and recorded in the ledger.
  const previousMissing = new Map(
    asArray(previousSnapshot.missingEssentials).map((gap) => [gap.id, gap])
  );
  const currentMissing = new Map(
    asArray(currentSnapshot.missingEssentials).map((gap) => [gap.id, gap])
  );

  for (const [id, gap] of previousMissing.entries()) {
    if (!currentMissing.has(id)) {
      resolved.push({
        id,
        text: gap.label || itemText(gap),
        from: 'missing',
        to: 'resolved',
        parts: []
      });
    }
  }

  for (const [id, gap] of currentMissing.entries()) {
    if (!previousMissing.has(id)) {
      added.push({
        id,
        text: gap.label || itemText(gap),
        status: 'missing',
        category: 'missing_decision'
      });
    }
    stillOpen.push({
      id,
      text: gap.label || itemText(gap),
      status: 'missing',
      reasonText: gap.whyItMatters
    });
  }

  return { resolved, updated, added, stillOpen };
}

function compareOverview(previousVersion, currentVersion) {
  const fields = [
    ['projectTitle', 'Project title'],
    ['targetDeadline', 'Target deadline'],
    ['budget', 'Budget'],
    ['definitionOfDone', 'Definition of done']
  ];

  return fields
    .map(([field, label]) => {
      const previous = valueFrom(previousVersion, field);
      const current = valueFrom(currentVersion, field);
      return {
        field,
        label,
        previous,
        current,
        changed: String(previous) !== String(current),
        parts: diffWords(previous, current)
      };
    })
    .filter((entry) => entry.changed);
}

function uniqueBy(items, keyFactory) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = keyFactory(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

/**
 * Compare two version records (or raw snapshots) and return a human-readable
 * structured diff. The first version has no predecessor, so every current
 * confirmed item is reported as added and every open item as still open.
 */
export function diffBriefVersions(previousVersion, currentVersion) {
  const previousSnapshot = snapshotOf(previousVersion);
  const currentSnapshot = snapshotOf(currentVersion);

  const itemDiff = compareItems(previousSnapshot, currentSnapshot);
  const fieldChanges = previousVersion ? compareOverview(previousVersion, currentVersion) : [];

  const resolved = uniqueBy(itemDiff.resolved, (item) => `${item.id}:${item.to}`);
  const updated = uniqueBy(itemDiff.updated, (item) => `${item.id}:${item.to}`);
  const added = uniqueBy(itemDiff.added, (item) => `${item.id}:${item.status}`);
  const stillOpen = uniqueBy(itemDiff.stillOpen, (item) => `${item.id}:${item.status}`);

  const counts = {
    resolved: resolved.length,
    updated: updated.length,
    added: added.length,
    stillOpen: stillOpen.length
  };

  const summary = previousVersion
    ? `${counts.resolved} resolved · ${counts.updated} updated · ${counts.added} added · ${counts.stillOpen} still open`
    : `${counts.added} added · ${counts.stillOpen} still open`;

  return {
    hasPrevious: Boolean(previousVersion),
    counts,
    summary,
    resolved,
    updated,
    added,
    stillOpen,
    fieldChanges
  };
}

/**
 * Build the diff for a list of versions, where each entry after the first gets
 * a `diffFromPrevious`. This is used when saving a new revision server-side.
 */
export function attachVersionDiffs(versions = []) {
  return asArray(versions).map((version, index) => {
    if (index === 0) return { ...version, diffFromPrevious: null };
    return {
      ...version,
      diffFromPrevious: diffBriefVersions(versions[index - 1], version)
    };
  });
}
