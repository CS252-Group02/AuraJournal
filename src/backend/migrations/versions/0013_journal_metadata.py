"""Store optional user-selected journal metadata without rewriting old entries."""
from alembic import op
import sqlalchemy as sa

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("journal_entries", sa.Column("title", sa.Text(), nullable=True))
    op.add_column("journal_entries", sa.Column("category", sa.Text(), nullable=True))
    op.create_check_constraint("ck_journal_entries_category", "journal_entries",
                               "category IN ('personal', 'study', 'work', 'habits', 'other')")


def downgrade():
    op.drop_constraint("ck_journal_entries_category", "journal_entries", type_="check")
    op.drop_column("journal_entries", "category")
    op.drop_column("journal_entries", "title")
