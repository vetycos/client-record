import { FilterBar } from "./ui";

export function DateBranchFilter({
  range, branch, branches, showBranch = true, extra, rangeKeys = ["today", "yesterday", "week", "month", "last30", "fy", "custom"],
}: {
  range: { key: string; from: string; to: string };
  branch: string;
  branches: { id: number; name: string }[];
  showBranch?: boolean;
  extra?: React.ReactNode;
  rangeKeys?: string[];
}) {
  const labels: Record<string, string> = { today: "Today", yesterday: "Yesterday", week: "This Week", month: "This Month", last30: "Last 30 days", fy: "This FY", custom: "Custom range" };
  return (
    <FilterBar>
      <div className="field w-40">
        <label>Period</label>
        <select name="range" defaultValue={range.key}>
          {rangeKeys.map((k) => <option key={k} value={k}>{labels[k]}</option>)}
        </select>
      </div>
      <div className="field w-36"><label>From (custom)</label><input type="date" name="from" defaultValue={range.from} /></div>
      <div className="field w-36"><label>To (custom)</label><input type="date" name="to" defaultValue={range.to} /></div>
      {showBranch && (
        <div className="field w-44">
          <label>Branch</label>
          <select name="branch" defaultValue={branch}>
            {branches.length > 1 && <option value="all">All Branches</option>}
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </div>
      )}
      {extra}
    </FilterBar>
  );
}
