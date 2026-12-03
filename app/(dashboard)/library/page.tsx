import Link from "next/link";
import { getOrCreateUser } from "@/lib/users";
import { listAds } from "@/lib/ads";
import { Label } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const user = await getOrCreateUser();
  const rows = await listAds(user.id);

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-paper">
      <div className="border-b border-rule bg-paper/85 px-6 py-4">
        <Label>My ads</Label>
        <h1 className="mt-1 font-display text-2xl leading-tight text-ink">
          Everything you&apos;ve generated
        </h1>
        <p className="mt-1 text-sm text-muted">
          {rows.length} image{rows.length === 1 ? "" : "s"}
        </p>
      </div>

      <div className="p-6">
        {rows.length === 0 ? (
          <div className="mx-auto max-w-md rounded-artifact border border-dashed border-rule bg-white p-10 text-center">
            <p className="text-sm text-muted">
              No images yet. Create your first one in the Image Studio — it&apos;ll show up here.
            </p>
            <Link
              href="/task"
              className="mt-4 inline-block rounded bg-accent px-4 py-2 text-sm font-medium text-ink hover:bg-accent-hover"
            >
              Open Image Studio
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {rows.map((r, i) => (
              <a
                key={`${r.url}-${i}`}
                href={r.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group block overflow-hidden rounded border border-rule bg-white transition-colors hover:border-strategy"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.url}
                  alt={r.headline || "Generated image"}
                  loading="lazy"
                  className="aspect-square w-full bg-canvas object-cover"
                />
                {r.headline && (
                  <div className="truncate px-3 py-2 text-xs text-ink">{r.headline}</div>
                )}
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
