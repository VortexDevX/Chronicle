"use client";

import Link from "next/link";
import { ArrowRight, Clock3 } from "lucide-react";
import { MediaArtwork } from "@/components/MediaArtwork";
import type { HomePayload } from "@/types/media";
import { relativeTime } from "@/utils/format";
import { formatProgress } from "@/utils/progress";

interface HomeReadingAsideProps {
  payload: HomePayload | null;
  styles: Record<string, string>;
}

function shortUnit(mediaType: string) {
  return mediaType === "Anime" || mediaType === "Donghua" ? "Ep" : "Ch";
}

/** Right journal sidebar showing weekly reading rhythm, new tracker releases, and recent activity. */
export function HomeReadingAside({ payload, styles }: HomeReadingAsideProps) {
  const week = payload?.rhythm ?? [];
  const activeDays = week.filter((day) => day.events > 0).length;
  const maximumEvents = Math.max(1, ...week.map((day) => day.events));
  const activityUnavailable = payload?.partial_failures?.includes("seven-day activity");
  const updatesUnavailable = payload?.partial_failures?.includes("updates");

  return (
    <aside className={styles.aside} aria-label="Your reading journal">
      <section className={styles.week} data-motion-reveal aria-labelledby="week-title">
        <div className={styles.heading}>
          <h2 id="week-title">A week in stories</h2>
          <span className={styles.caption}>Past 7 days</span>
        </div>
        {activityUnavailable ? (
          <p className={styles.emptyCopy}>Your activity is temporarily unavailable.</p>
        ) : (
          <>
            <p className={styles.weekNumber}>
              <strong>{activeDays}</strong>
              <span>active {activeDays === 1 ? "day" : "days"}</span>
            </p>
            {week.length > 0 && (
              <ol className={styles.weekChart} aria-label="Daily progress activity">
                {week.map((day) => (
                  <li
                    key={day.date}
                    aria-label={`${day.date}: ${day.events} log entries`}
                    title={`${day.date}: ${day.events} log entries`}
                  >
                    <div>
                      <i
                        style={{
                          height: `${Math.max(5, (day.events / maximumEvents) * 100)}%`,
                        }}
                        data-active={day.events > 0}
                      />
                    </div>
                    <span aria-hidden="true">
                      {new Date(day.date).toLocaleDateString("en", {
                        weekday: "narrow",
                        timeZone: "UTC",
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <Link className={styles.textLink} href="/analytics">
              View activity stats <ArrowRight size={15} />
            </Link>
          </>
        )}
      </section>

      <section className={styles.desk} data-motion-reveal aria-labelledby="release-title">
        <div className={styles.heading}>
          <h2 id="release-title">New releases</h2>
          <Link href="/updates" aria-label="View all updates">
            <ArrowRight size={18} />
          </Link>
        </div>
        {updatesUnavailable ? (
          <p className={styles.emptyCopy}>Release updates are temporarily unavailable.</p>
        ) : payload?.updates.length ? (
          <div className={styles.releaseList}>
            {payload.updates.map((item) => (
              <Link href="/updates" key={item._id} className={styles.release}>
                <MediaArtwork media={item} />
                <div>
                  <strong>{item.title}</strong>
                  <small>
                    {shortUnit(item.media_type)} {formatProgress(item.latest_remote_progress ?? 0)}{" "}
                    available
                  </small>
                </div>
                <span>+{formatProgress(item.unread_delta)}</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className={styles.emptyCopy}>No unread releases from your trackers.</p>
        )}
      </section>

      <section className={styles.log} data-motion-reveal aria-labelledby="log-title">
        <div className={styles.heading}>
          <h2 id="log-title">Recent activity</h2>
        </div>
        {activityUnavailable ? (
          <p className={styles.emptyCopy}>Your reading log is temporarily unavailable.</p>
        ) : payload?.activity.length ? (
          <ol className={styles.timeline}>
            {payload.activity.map((event) => (
              <li key={event._id}>
                <span className={styles.timelineDot} aria-hidden="true" />
                <div>
                  <strong>{event.title}</strong>
                  <small>
                    <Clock3 size={11} /> {relativeTime(event.occurred_at)}
                  </small>
                </div>
                <span>
                  {event.delta > 0 ? "+" : ""}
                  {formatProgress(event.delta)}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className={styles.emptyCopy}>No episodes or chapters logged this week.</p>
        )}
      </section>
    </aside>
  );
}
