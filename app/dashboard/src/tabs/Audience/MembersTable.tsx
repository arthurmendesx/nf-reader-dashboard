import { type AudienceMember, COLUMNS } from "./config";

// One row per panelist, with the purchases that put them in the audience.
export const MembersTable = ({ members }: { members: AudienceMember[] }) => (
  <table>
    <thead>
      <tr>
        {COLUMNS.map(({ label, isNumber }) => (
          <th key={label} className={isNumber ? "num" : ""}>
            {label}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {members.map((member) => (
        <tr key={member.panelistId}>
          {COLUMNS.map(({ label, value, isNumber }) => (
            <td key={label} className={isNumber ? "num" : ""}>
              {value(member)}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
