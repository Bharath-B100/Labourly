-- Forward-only migration: seed the full set of primary trades and matching sub-skills
-- advertised across both the web and mobile apps, while preserving existing V4/V5 entries.
INSERT INTO labour_categories (code, name) VALUES
  ('MASON', 'Mason'),
  ('PAINTER', 'Painter'),
  ('WELDER', 'Welder'),
  ('HELPER', 'Helper'),
  ('TILE_WORK', 'Tile & Flooring'),
  ('AC_TECHNICIAN', 'AC & Appliance Technician'),
  ('CLEANER', 'Cleaner')
ON CONFLICT (code) DO NOTHING;

INSERT INTO trade_skills (trade_id, code, name)
SELECT c.id, s.code, s.name
FROM labour_categories c
JOIN (VALUES
  ('MASON', 'MASON_BRICKWORK', 'Brickwork'),
  ('MASON', 'MASON_PLASTERING', 'Plastering'),
  ('MASON', 'MASON_CONCRETE', 'Concreting & flooring'),
  ('MASON', 'MASON_REPAIRS', 'Wall repairs'),
  ('PAINTER', 'PAINTER_INTERIOR', 'Interior painting'),
  ('PAINTER', 'PAINTER_EXTERIOR', 'Exterior painting'),
  ('PAINTER', 'PAINTER_PUTTY_PRIMER', 'Putty & primer'),
  ('PAINTER', 'PAINTER_TEXTURE', 'Texture finishes'),
  ('WELDER', 'WELDER_GATES_GRILLS', 'Gates & grills'),
  ('WELDER', 'WELDER_ARC', 'Arc welding'),
  ('WELDER', 'WELDER_FABRICATION', 'Steel fabrication'),
  ('WELDER', 'WELDER_REPAIRS', 'Metal repairs'),
  ('HELPER', 'HELPER_SITE_SUPPORT', 'Site support'),
  ('HELPER', 'HELPER_LOADING', 'Loading & unloading'),
  ('HELPER', 'HELPER_MATERIAL_HANDLING', 'Material handling'),
  ('HELPER', 'HELPER_CLEANING', 'Site clearing'),
  ('TILE_WORK', 'TILE_FLOOR', 'Floor tiling'),
  ('TILE_WORK', 'TILE_WALL', 'Wall tiling'),
  ('TILE_WORK', 'TILE_MARBLE_GRANITE', 'Marble & granite'),
  ('TILE_WORK', 'TILE_GROUTING', 'Grouting & repairs'),
  ('AC_TECHNICIAN', 'AC_INSTALL_SERVICE', 'AC installation & service'),
  ('AC_TECHNICIAN', 'AC_GAS_REFILL', 'Gas refilling'),
  ('AC_TECHNICIAN', 'AC_FRIDGE_WASHER', 'Refrigerator & washing machine'),
  ('AC_TECHNICIAN', 'AC_REPAIR', 'Appliance repair'),
  ('CLEANER', 'CLEANER_DEEP', 'Deep cleaning'),
  ('CLEANER', 'CLEANER_POST_CONSTRUCTION', 'Post-construction cleaning'),
  ('CLEANER', 'CLEANER_HOME_OFFICE', 'Home & office cleaning'),
  ('CLEANER', 'CLEANER_BATHROOM_KITCHEN', 'Bathroom & kitchen')
) AS s(trade, code, name) ON c.code = s.trade
ON CONFLICT (code) DO NOTHING;
