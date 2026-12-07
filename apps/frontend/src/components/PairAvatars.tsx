import type { PairUser } from "@/hooks/useMe";
import { Avatar } from "./Avatar";

export function PairAvatars({ users, femaleUserId, size = 34 }: { users: PairUser[]; femaleUserId?: string | null; size?: number }) {
  return <div className="flex shrink-0" aria-label={users.map(user => user.displayName ?? user.firstName).join(" и ")}>
    {users.slice(0, 2).map((user, index) => <span key={user.id} className={index ? "-ml-2.5 rounded-full border-2 border-bg" : "rounded-full border-2 border-bg"} aria-hidden="true">
      <Avatar label={(user.displayName ?? user.firstName).trim().charAt(0).toUpperCase()} variant={!femaleUserId ? "unknown" : user.id === femaleUserId ? "girl" : "boy"} size={size - 4} />
    </span>)}
  </div>;
}
