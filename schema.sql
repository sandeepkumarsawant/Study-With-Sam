CREATE TABLE IF NOT EXISTS st_lectures (
  student text NOT NULL,
  id text NOT NULL,
  subject text NOT NULL DEFAULT '',
  title text NOT NULL DEFAULT '',
  pos real NOT NULL DEFAULT 0,
  done boolean NOT NULL DEFAULT false,
  deleted boolean NOT NULL DEFAULT false,
  updated bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (student, id)
);
-- One row per device, day and lecture, so two devices add up and retries never double count
CREATE TABLE IF NOT EXISTS st_study (
  student text NOT NULL,
  device text NOT NULL,
  day text NOT NULL,
  lecture_id text NOT NULL,
  seconds real NOT NULL,
  PRIMARY KEY (student, device, day, lecture_id)
);
