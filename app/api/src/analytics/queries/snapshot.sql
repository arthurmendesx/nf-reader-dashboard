-- Which build answered: the front compares two answers only when their buildId matches.
SELECT build_id AS "buildId", strftime(built_at, '%Y-%m-%dT%H:%M:%SZ') AS "builtAt" FROM snapshot;
