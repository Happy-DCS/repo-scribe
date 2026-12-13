export function diffLines(before: string, after: string): string[] {
    const a = before ? before.split("\n") : [];
    const b = after ? after.split("\n") : [];
    const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
            common[i][j] = a[i] === b[j] ? common[i + 1][j + 1] + 1 : Math.max(common[i + 1][j], common[i][j + 1]);
        }
    }

    const changes: string[] = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            i += 1;
            j += 1;
        } else if (i < a.length && (j >= b.length || common[i + 1][j] >= common[i][j + 1])) {
            changes.push(`- ${a[i]}`);
            i += 1;
        } else {
            changes.push(`+ ${b[j]}`);
            j += 1;
        }
    }
    return changes;
}
