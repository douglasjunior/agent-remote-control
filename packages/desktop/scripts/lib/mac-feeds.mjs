/**
 * Joins the `latest-mac.yml` update feeds of the arm64 and the x64 builds into one: their `files` lists together, the
 * rest from the first. electron-updater picks the file of its own architecture from that list, so one feed per release
 * serves both kinds of Mac.
 * @param {readonly string[]} feeds
 * @returns {string}
 */
export function mergeMacFeeds(feeds) {
  if (feeds.length === 0) {
    throw new Error('No latest-mac.yml to merge');
  }
  const [first, ...others] = feeds.map(feed => feed.replace(/\r\n/g, '\n').split('\n'));
  const entries = others.flatMap(lines => fileEntries(lines));
  const end = filesEnd(first);
  return [...first.slice(0, end), ...entries, ...first.slice(end)].join('\n');
}

/** @param {readonly string[]} lines */
function filesStart(lines) {
  const index = lines.indexOf('files:');
  if (index < 0) {
    throw new Error('A latest-mac.yml has no files list');
  }
  return index + 1;
}

/** The line after the last indented line of the `files` list. @param {readonly string[]} lines */
function filesEnd(lines) {
  let index = filesStart(lines);
  while (index < lines.length && lines[index].startsWith(' ')) {
    index += 1;
  }
  return index;
}

/** @param {readonly string[]} lines */
function fileEntries(lines) {
  return lines.slice(filesStart(lines), filesEnd(lines));
}
