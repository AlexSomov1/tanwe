ALTER TYPE "GrowthActivityKind" ADD VALUE 'APP_VISIT';

-- Earlier app openings were not stored. Their active-day history cannot be
-- reconstructed from tasks or events because those are different actions.
