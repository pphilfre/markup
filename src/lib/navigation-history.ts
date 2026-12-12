/** A bounded visit history. Invalid destinations are skipped when files are deleted. */
export class VisitHistory<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private current: T, private key: (visit: T) => string) {}
  get canGoBack() { return this.past.length > 0; }
  get canGoForward() { return this.future.length > 0; }
  reset(next: T) { this.current = next; this.past = []; this.future = []; }
  visit(next: T) {
    if (this.key(next) === this.key(this.current)) return;
    this.past = [...this.past, this.current].slice(-100);
    this.current = next;
    this.future = [];
  }
  move(direction: "back" | "forward", valid: (visit: T) => boolean): T | null {
    const source = direction === "back" ? this.past : this.future;
    let next: T | undefined;
    while ((next = source.pop()) !== undefined) {
      if (!valid(next)) continue;
      (direction === "back" ? this.future : this.past).push(this.current);
      this.current = next;
      return next;
    }
    return null;
  }
}
