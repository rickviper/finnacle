'use client';

import { useState, useEffect, useCallback } from 'react';
import { Plus, Edit, Trash2, ChevronRight, Loader2, FolderOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormLabel, FormControl, FormDescription, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { CategoryDot } from '@/components/category-dot';
import { useToast } from '@/hooks/use-toast';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

/**
 * Radix Select rejects an empty-string item value, so "no parent category"
 * is represented by a sentinel that is mapped back to null before submitting.
 */
const NO_PARENT_VALUE = '__none__';

const categorySchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  icon: z.string().optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#141414'),
  parentId: z.string().optional(),
  isDefault: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
});

// The form holds the raw input values; the schema validates and normalises
// them. `z.input` is what the fields hold, `z.output` is what is submitted.
type CategoryFormInput = z.input<typeof categorySchema>;
type CategoryForm = z.output<typeof categorySchema>;

interface Category {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  parentId: string | null;
  isDefault: boolean;
  sortOrder: number;
  children: Category[];
}

function CategoryRow({
  category,
  level = 0,
  onEdit,
  onDelete,
}: {
  category: Category;
  level?: number;
  onEdit: (category: Category) => void;
  onDelete: (categoryId: string) => void;
}) {
  const hasChildren = category.children.length > 0;
  const [expanded, setExpanded] = useState(true);

  return (
    <>
      <div className="flex items-center gap-2 rounded-md py-1.5 pr-1 transition-colors hover:bg-secondary/40" style={{ paddingLeft: `${level * 24 + 12}px` }} data-testid={`category-row-${category.id}`}>
        {hasChildren && (
          <button onClick={() => setExpanded(!expanded)} className="rounded p-1 text-muted-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={expanded ? 'Collapse' : 'Expand'} aria-expanded={expanded} data-testid={`category-toggle-${category.id}`}>
            <ChevronRight className={`h-4 w-4 transition-transform ${expanded ? 'rotate-90' : ''}`} />
          </button>
        )}
        {!hasChildren && <span className="w-6" />}
        <CategoryDot color={category.color} className="h-2.5 w-2.5" />
        <span className="font-medium text-foreground" data-testid={`category-name-${category.id}`}>{category.name}</span>
        {category.isDefault && <Badge variant="outline" className="ml-2 text-xs">Default</Badge>}
        <div className="flex-1" />
        <Button variant="ghost" size="icon" onClick={() => onEdit(category)} aria-label={`Edit ${category.name}`} data-testid={`edit-category-${category.id}`}><Edit className="h-4 w-4" /></Button>
        {!category.isDefault && <Button variant="ghost" size="icon" onClick={() => onDelete(category.id)} aria-label={`Delete ${category.name}`} data-testid={`delete-category-${category.id}`}><Trash2 className="h-4 w-4" /></Button>}
      </div>
      {expanded && hasChildren && (
        <div className="border-l-2 border-border ml-4">
          {category.children.map(child => (
            // Each row supplies its own category to these shared handlers.
            // Closing over `child` here would make deeper rows edit their parent.
            <CategoryRow
              key={child.id}
              category={child}
              level={level + 1}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </div>
      )}
    </>
  );
}

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch('/api/categories');
      if (res.ok) {
        const data = await res.json();
        setCategories(data.categories || []);
      }
    } catch (error) {
      console.error('Failed to fetch categories:', error);
      toast({ title: 'Error', description: 'Failed to load categories', variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  const form = useForm<CategoryFormInput, unknown, CategoryForm>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: '',
      icon: '',
      color: '#141414',
      parentId: NO_PARENT_VALUE,
      isDefault: false,
      sortOrder: 0,
    },
  });

  const handleSubmit = async (data: CategoryForm) => {
    setIsSubmitting(true);
    try {
      const url = editingCategory ? `/api/categories/${editingCategory.id}` : '/api/categories';
      const method = editingCategory ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          parentId: data.parentId === NO_PARENT_VALUE ? null : data.parentId,
        }),
      });

      if (res.ok) {
        toast({ title: editingCategory ? 'Category updated' : 'Category created' });
        setDialogOpen(false);
        setEditingCategory(null);
        form.reset({ color: '#141414' });
        fetchCategories();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to save category', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to save category', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEdit = (category: Category) => {
    setEditingCategory(category);
    form.reset({
      name: category.name,
      icon: category.icon ?? undefined,
      color: category.color,
      parentId: category.parentId || NO_PARENT_VALUE,
      isDefault: category.isDefault,
      sortOrder: category.sortOrder,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this category?')) return;

    try {
      const res = await fetch(`/api/categories/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast({ title: 'Category deleted' });
        fetchCategories();
      } else {
        const err = await res.json();
        toast({ title: 'Error', description: err.error || 'Failed to delete category', variant: 'destructive' });
      }
    } catch {
      toast({ title: 'Error', description: 'Failed to delete category', variant: 'destructive' });
    }
  };

  const handleNew = (parentId?: string) => {
    setEditingCategory(null);
    form.reset({ parentId: parentId || NO_PARENT_VALUE, color: '#141414' });
    setDialogOpen(true);
  };

  const topLevelCategories = categories.filter(c => !c.parentId);

  // A category and every descendant are invalid parent choices. Filtering
  // only the row being edited allowed A <-> B cycles from the UI.
  const invalidParentIds = new Set<string>();
  if (editingCategory) {
    invalidParentIds.add(editingCategory.id);
    let changed = true;
    while (changed) {
      changed = false;
      for (const category of categories) {
        if (
          category.parentId &&
          invalidParentIds.has(category.parentId) &&
          !invalidParentIds.has(category.id)
        ) {
          invalidParentIds.add(category.id);
          changed = true;
        }
      }
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Categories</h1>
          <p className="text-sm text-muted-foreground">Manage your transaction categories</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button onClick={() => handleNew()} data-testid="add-category-button">
              <Plus className="mr-2 h-4 w-4" />
              Add Category
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-[500px]">
            <Form form={form} onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4" data-testid="category-form">
                <DialogHeader>
                  <DialogTitle>{editingCategory ? 'Edit Category' : 'New Category'}</DialogTitle>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <FormField
                    control={form.control}
                    name="name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Name</FormLabel>
                        <FormControl><Input placeholder="Groceries" {...field} disabled={isSubmitting} data-testid="category-name-input" /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="icon"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Icon (Lucide name)</FormLabel>
                        <FormControl><Input placeholder="Utensils" {...field} disabled={isSubmitting} data-testid="category-icon-input" /></FormControl>
                        <FormDescription>Lucide icon name (e.g., ShoppingCart, Coffee, Car)</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="color"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Color</FormLabel>
                        <FormControl>
                          <Input type="color" {...field} className="h-10 w-10 p-0 cursor-pointer" disabled={isSubmitting} data-testid="category-color-input" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="parentId"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Parent Category (optional)</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value ?? ''} disabled={isSubmitting}>
                          <FormControl>
                            <SelectTrigger data-testid="parent-category-select">
                              <SelectValue placeholder="None" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value={NO_PARENT_VALUE}>None (Top Level)</SelectItem>
                            {categories.filter(c => !invalidParentIds.has(c.id)).map(cat => (
                              <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="isDefault"
                      render={({ field }) => (
                        <FormItem className="flex items-center space-x-2">
                          <FormControl>
                            <input type="checkbox" checked={field.value} onChange={e => field.onChange(e.target.checked)} className="h-4 w-4 rounded border-input" disabled={isSubmitting} />
                          </FormControl>
                          <FormLabel>Default</FormLabel>
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="sortOrder"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Sort Order</FormLabel>
                          <FormControl><Input type="number" step="1" {...field} onChange={(e) => field.onChange(e.target.valueAsNumber)} disabled={isSubmitting} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button type="submit" disabled={isSubmitting} data-testid="category-submit-button">
                    {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Save'}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => { setDialogOpen(false); setEditingCategory(null); form.reset({ color: '#141414' }); }}>
                    Cancel
                  </Button>
                </DialogFooter>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Category Hierarchy</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : categories.length === 0 ? (
            <div className="text-center py-8">
              <FolderOpen className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-medium text-foreground">No categories yet</h3>
              <p className="mt-2 text-muted-foreground">Create your first category to start organizing transactions.</p>
              <Button onClick={() => handleNew()} className="mt-4">
                <Plus className="mr-2 h-4 w-4" />
                Add Category
              </Button>
            </div>
          ) : (
            <div className="space-y-1">
              {topLevelCategories.map(category => (
                <div key={category.id} className="space-y-1">
                  {/* CategoryRow renders its own children recursively */}
                  <CategoryRow
                    category={category}
                    onEdit={handleEdit}
                    onDelete={handleDelete}
                  />
                  {topLevelCategories.indexOf(category) < topLevelCategories.length - 1 && <Separator className="my-4" />}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}