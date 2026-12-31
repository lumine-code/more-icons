"use strict";

// Scrolling a project can visit every path in it. Keep two batches so
// reversing direction across a boundary still hits the immediately preceding
// rows, without moving keys or walking an eviction queue for each lookup.
const BATCH_SIZE = 2048;

module.exports = class LookupCache {
  constructor() {
    this.clear();
  }

  clear() {
    this.current = new Map();
    this.previous = new Map();
  }

  get size() {
    return this.current.size + this.previous.size;
  }

  get(key) {
    const value = this.current.get(key);
    // A cached miss is null. Only undefined requires a new lookup.
    return value === undefined ? this.previous.get(key) : value;
  }

  set(key, value) {
    if (this.current.size >= BATCH_SIZE) {
      this.previous = this.current;
      this.current = new Map();
    }
    this.current.set(key, value);
  }
};
