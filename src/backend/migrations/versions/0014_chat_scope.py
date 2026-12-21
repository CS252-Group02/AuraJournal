"""Persist immutable journal conversation scope."""
from alembic import op
import sqlalchemy as sa
revision = '0014'
down_revision = '0013'
branch_labels = depends_on = None

def upgrade():
    op.add_column('reflection_chats', sa.Column('context', sa.String(64), nullable=True))
    op.create_unique_constraint('uq_chat_owner_context', 'reflection_chats', ['user_id', 'context'])

def downgrade():
    op.drop_constraint('uq_chat_owner_context', 'reflection_chats', type_='unique')
    op.drop_column('reflection_chats', 'context')
