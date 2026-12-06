import {describe,it,expect} from "vitest";
import {createAdminUserSchema,updateAdminUserSchema} from "../src/lib/validators/admin-user";
describe("Admin optional email regression",()=>{
  const required={username:"fixture-user",displayName:"Fixture",password:"FixturePassword!123",roleKeys:["fixture"]};
  it("accepts omitted and blank optional create email but rejects malformed addresses",()=>{
    expect(createAdminUserSchema.safeParse(required).success).toBe(true);
    expect(createAdminUserSchema.safeParse({...required,email:""}).success).toBe(true);
    expect(createAdminUserSchema.safeParse({...required,email:"invalid"}).success).toBe(false);
  });
  it("accepts clearing edit email while preserving validation",()=>{
    expect(updateAdminUserSchema.safeParse({email:""}).success).toBe(true);
    expect(updateAdminUserSchema.safeParse({email:null}).success).toBe(true);
    expect(updateAdminUserSchema.safeParse({email:"invalid"}).success).toBe(false);
  });
});
