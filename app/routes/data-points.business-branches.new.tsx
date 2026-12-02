import type { LoaderFunctionArgs, ActionFunctionArgs, MetaFunction } from "react-router";
import { Form, useLoaderData, useNavigation, redirect, Link } from "react-router";
import { requireAuth } from "~/lib/auth.server";
import { prisma } from "~/lib/prisma.server";
import { readBranchFields } from "~/lib/business-branch-rules";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { AdminLayout } from "~/components/AdminLayout";

export const meta: MetaFunction = () => {
  return [
    { title: "New Business Branch - Cargo Care" },
    { name: "description", content: "Create a new business branch" },
  ];
};

export async function loader({ request }: LoaderFunctionArgs) {
  const user = await requireAuth(request);
  
  if (user.role.name !== "ADMIN") {
    return redirect("/dashboard");
  }

  return { user };
}

export async function action({ request }: ActionFunctionArgs) {
  const user = await requireAuth(request);
  
  if (user.role.name !== "ADMIN") {
    return redirect("/dashboard");
  }

  const formData = await request.formData();
  const fields = readBranchFields(formData.get("name"), formData.get("code"));

  if ("error" in fields) {
    return Response.json({ error: fields.error }, { status: 400 });
  }

  try {
    await prisma.businessBranch.create({
      data: { name: fields.name, code: fields.code },
    });
    return redirect("/data-points/business-branches");
  } catch (error: any) {
    console.error("Error creating business branch:", error);
    if (error.code === "P2002") {
      return Response.json({ error: "Business branch code already exists" }, { status: 400 });
    }
    return Response.json({ error: "Failed to create business branch" }, { status: 500 });
  }
}

export default function NewBusinessBranchPage() {
  const { user } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isSubmitting = navigation.state === "submitting";

  return (
    <AdminLayout user={user}>
      <div className="max-w-2xl mx-auto">
        <div className="bg-white shadow rounded-lg">
          <div className="px-6 py-4 border-b border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold text-gray-900">New Business Branch</h1>
                <p className="mt-1 text-sm text-gray-600">Add a new business branch to the system</p>
              </div>
              <Link
                to="/data-points/business-branches"
                className="text-gray-400 hover:text-gray-600"
              >
                <span className="sr-only">Close</span>
                ✕
              </Link>
            </div>
          </div>

          <Form method="post" className="px-6 py-6 space-y-6">
            <div>
              <Label htmlFor="name">Branch Name</Label>
              <Input
                id="name"
                name="name"
                type="text"
                required
                className="mt-1"
                placeholder="Enter branch name"
              />
            </div>

            <div>
              <Label htmlFor="code">Branch Code</Label>
              <Input
                id="code"
                name="code"
                type="text"
                required
                className="mt-1"
                placeholder="Enter unique branch code"
              />
            </div>

            <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200">
              <Link
                to="/data-points/business-branches"
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
              >
                Cancel
              </Link>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded-md hover:bg-blue-700"
              >
                {isSubmitting ? "Creating..." : "Create Branch"}
              </Button>
            </div>
          </Form>
        </div>
      </div>
    </AdminLayout>
  );
}
